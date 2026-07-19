"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { answerDiff, beijingDate, mergeWords, normalizeAnswer, readingScore, spellingScore } from "./learning-utils";
import type { Accent, DailyPlan, Profile, WordLexeme } from "./types";
import { WORD_CATEGORIES } from "./types";
import { WORDS, WORDS_BY_ID } from "./words";

type Tab = "today" | "library" | "calendar" | "settings";
type SortMode = "textbook" | "az" | "category";
type AttemptMode = "spelling" | "reading";
type Checkin = { date: string; completedAt: string };
type SpeechResultEvent = { results: ArrayLike<{ 0: { transcript: string; confidence: number } }> };
type SpeechErrorEvent = { error: string };
type Recognition = {
  lang: string; interimResults: boolean; maxAlternatives: number;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: SpeechErrorEvent) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  abort?: () => void;
};
type RecognitionConstructor = new () => Recognition;

const TAB_LABELS: Array<{ id: Tab; mark: string; label: string }> = [
  { id: "today", mark: "今", label: "今日" },
  { id: "library", mark: "词", label: "词库" },
  { id: "calendar", mark: "签", label: "打卡" },
  { id: "settings", mark: "设", label: "设置" },
];

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers || {}) } });
  const data = await response.json() as T & { error?: string };
  if (!response.ok) throw new Error(data.error || "操作没有完成，请稍后重试");
  return data;
}

function sourceLabel(word: WordLexeme) {
  return `${word.grade}年级${word.term}册 · Unit ${word.unit}`;
}

function speak(text: string, accent: Accent, rate = 0.88) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = accent;
  utterance.rate = rate;
  const voices = window.speechSynthesis.getVoices();
  utterance.voice = voices.find((voice) => voice.lang === accent) || voices.find((voice) => voice.lang.startsWith(accent.slice(0, 2))) || null;
  window.speechSynthesis.speak(utterance);
}

function formatChineseDate() {
  return new Intl.DateTimeFormat("zh-CN", { timeZone: "Asia/Shanghai", month: "long", day: "numeric", weekday: "short" }).format(new Date());
}

function streakFrom(checkins: Checkin[]) {
  const dates = new Set(checkins.map((item) => item.date));
  const cursor = new Date(`${beijingDate()}T12:00:00+08:00`);
  if (!dates.has(beijingDate(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (dates.has(beijingDate(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

function Brand() {
  return <div className="brand"><span className="brand-leaf" aria-hidden="true" /><span>词芽</span></div>;
}

function SpeakerButton({ word, accent, slow = false }: { word: string; accent: Accent; slow?: boolean }) {
  const [playing, setPlaying] = useState(false);
  return (
    <button
      className={`sound-button ${playing ? "is-playing" : ""}`}
      type="button"
      aria-label={`${slow ? "慢速" : "正常速度"}朗读 ${word}`}
      onClick={(event) => {
        event.stopPropagation();
        setPlaying(true);
        speak(word, accent, slow ? 0.58 : 0.88);
        window.setTimeout(() => setPlaying(false), slow ? 1300 : 900);
      }}
    >
      <span className="speaker-glyph" aria-hidden="true">))</span>{slow ? "慢速" : "朗读"}
    </button>
  );
}

function LoadingScreen() {
  return <main className="center-screen"><Brand /><div className="soft-loader" aria-label="正在加载"><span /><span /><span /></div></main>;
}

function Welcome({ onReady }: { onReady: (profile: Profile, code?: string) => void }) {
  const [mode, setMode] = useState<"start" | "create" | "unlock">("start");
  const [nickname, setNickname] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(action: "create" | "unlock") {
    setBusy(true); setError("");
    try {
      const data = await requestJson<{ profile: Profile; learningCode?: string }>("/api/session", {
        method: "POST", body: JSON.stringify({ action, nickname, code }),
      });
      onReady(data.profile, data.learningCode);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "操作没有完成");
    } finally { setBusy(false); }
  }

  return (
    <main className="welcome-shell">
      <section className="welcome-card">
        <div className="welcome-art" aria-hidden="true"><span className="book-shape" /><span className="word-bubble">Aa</span><span className="star-dot one" /><span className="star-dot two" /></div>
        <Brand />
        {mode === "start" ? <>
          <h1>每天一点，单词发芽</h1>
          <p>北京版小学英语词汇学习页<br />默写、朗读、计划和打卡都在这里。</p>
          <button className="primary-button" type="button" onClick={() => setMode("create")}>开始新的学习记录</button>
          <button className="text-button" type="button" onClick={() => setMode("unlock")}>我已有家庭学习码</button>
        </> : <form onSubmit={(event) => { event.preventDefault(); void submit(mode); }}>
          <button className="back-button" type="button" onClick={() => { setMode("start"); setError(""); }}>‹ 返回</button>
          <h1>{mode === "create" ? "给学习记录起个昵称" : "输入家庭学习码"}</h1>
          <p>{mode === "create" ? "不需要真实姓名，随时可以修改。" : "同一个学习码可在家里的 iPhone 和 iPad 使用。"}</p>
          {mode === "create" ? <label className="field-label">昵称<input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={16} placeholder="小小学习家" autoFocus /></label>
            : <label className="field-label">10位学习码<input className="code-input" value={code} onChange={(event) => setCode(event.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10))} maxLength={10} autoCapitalize="characters" autoCorrect="off" spellCheck={false} placeholder="例如 7KTR9M2WXP" autoFocus /></label>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="primary-button" disabled={busy || (mode === "unlock" && code.length !== 10)}>{busy ? "请稍候…" : mode === "create" ? "创建学习记录" : "进入词芽"}</button>
        </form>}
      </section>
      <p className="privacy-line">不收集姓名、邮箱或录音 · 学习码丢失后无法找回</p>
    </main>
  );
}

function CodeReveal({ code, onClose }: { code: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  return <div className="modal-backdrop" role="presentation"><section className="modal-card code-reveal" role="dialog" aria-modal="true" aria-labelledby="code-title">
    <span className="success-mark" aria-hidden="true">✓</span>
    <h2 id="code-title">学习记录创建好了</h2>
    <p>请把这串家庭学习码妥善保存。换设备时，用它就能继续学习。</p>
    <strong className="learning-code">{code}</strong>
    <button className="secondary-button" type="button" onClick={async () => { await navigator.clipboard?.writeText(code); setCopied(true); }}>{copied ? "已复制" : "复制学习码"}</button>
    <button className="primary-button" type="button" onClick={onClose}>我已经保存好了</button>
    <small>为了保护学习数据，服务器不会保存学习码原文。</small>
  </section></div>;
}

function TodayView({ profile, plan, checkins, onBuild, onPractice }: {
  profile: Profile; plan: DailyPlan | null; checkins: Checkin[]; onBuild: () => void; onPractice: (index?: number) => void;
}) {
  const totalTasks = (plan?.words.length || 0) * 2;
  const passedTasks = plan?.words.reduce((sum, item) => sum + Number(item.spellingPassed) + Number(item.readingPassed), 0) || 0;
  const percentage = totalTasks ? Math.round(passedTasks / totalTasks * 100) : 0;
  return <div className="view today-view">
    <header className="mobile-header"><Brand /><span className="date-pill">{formatChineseDate()}</span></header>
    <section className="hero-card">
      <div><p className="eyebrow">{plan?.status === "completed" ? "今日打卡完成" : "今天也稳稳向前"}</p><h1>{profile.nickname}，<br />准备好了吗？</h1><p>{plan ? `今天有 ${plan.words.length} 个单词等你掌握` : "先定一个轻松可完成的小计划吧"}</p></div>
      <div className="progress-orbit" style={{ "--progress": `${percentage * 3.6}deg` } as React.CSSProperties}><div><strong>{percentage}</strong><span>%</span></div></div>
    </section>

    {!plan ? <section className="empty-plan-card"><span className="mini-sprout" aria-hidden="true" /><h2>今天学几个单词？</h2><p>按年级、课本或词汇品类，选一组刚刚好的内容。</p><button className="primary-button compact" type="button" onClick={onBuild}>制定今日计划</button></section>
      : <section className={`plan-card ${plan.status === "completed" ? "completed" : ""}`}>
        <div className="section-heading"><div><span className="section-kicker">今日计划</span><h2>{plan.status === "completed" ? "全部掌握，真棒！" : `${passedTasks} / ${totalTasks} 项已达标`}</h2></div><span className="plan-count">{plan.words.length}词</span></div>
        <div className="progress-track"><span style={{ width: `${percentage}%` }} /></div>
        <div className="plan-word-list">
          {plan.words.slice(0, 5).map((item, index) => { const word = WORDS_BY_ID.get(item.wordId); return word ? <button type="button" key={item.wordId} onClick={() => onPractice(index)}>
            <span className="word-number">{String(index + 1).padStart(2, "0")}</span><span><strong>{word.english}</strong><small>{word.chinese}</small></span>
            <span className="mini-status"><i className={item.spellingPassed ? "done" : ""}>拼</i><i className={item.readingPassed ? "done" : ""}>读</i></span>
          </button> : null; })}
        </div>
        {plan.words.length > 5 && <p className="more-line">还有 {plan.words.length - 5} 个单词</p>}
        {plan.status === "active" ? <div className="plan-actions"><button className="primary-button compact" type="button" onClick={() => onPractice()}>继续学习</button><button className="secondary-button compact" type="button" onClick={onBuild}>调整计划</button></div>
          : <div className="celebration-strip"><span aria-hidden="true">✓</span><p><strong>已自动打卡</strong><small>连续学习 {streakFrom(checkins)} 天</small></p></div>}
      </section>}
    <section className="tip-card"><span className="tip-mark" aria-hidden="true">i</span><div><strong>学习小提示</strong><p>先听示范，再默写和朗读；短时多次比一次学很久更容易记牢。</p></div></section>
  </div>;
}

function PlanBuilder({ current, onClose, onSaved }: { current: DailyPlan | null; onClose: () => void; onSaved: (plan: DailyPlan) => void }) {
  const [grade, setGrade] = useState(1);
  const [term, setTerm] = useState<"上" | "下">("上");
  const [unit, setUnit] = useState(0);
  const [category, setCategory] = useState("全部品类");
  const [count, setCount] = useState(5);
  const [manual, setManual] = useState(false);
  const [selected, setSelected] = useState<string[]>(current?.words.map((item) => item.wordId) || []);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const candidates = useMemo(() => WORDS.filter((word) => word.grade === grade && word.term === term && (!unit || word.unit === unit) && (category === "全部品类" || word.primaryCategory === category)), [grade, term, unit, category]);
  const automatic = candidates.slice(0, count).map((word) => word.id);
  const finalSelection = manual ? selected : automatic;

  async function save() {
    setBusy(true); setError("");
    try {
      const data = await requestJson<{ plan: DailyPlan }>("/api/plan", { method: "POST", body: JSON.stringify({ wordIds: finalSelection }) });
      onSaved(data.plan);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "保存失败"); setBusy(false); }
  }

  return <div className="sheet-backdrop"><section className="bottom-sheet" role="dialog" aria-modal="true" aria-labelledby="plan-title">
    <div className="sheet-handle" /><div className="sheet-title"><div><span className="section-kicker">只在完成前可调整</span><h2 id="plan-title">制定今日计划</h2></div><button className="close-button" type="button" onClick={onClose} aria-label="关闭">×</button></div>
    <div className="plan-form-grid">
      <label>年级<select value={grade} onChange={(event) => { setGrade(Number(event.target.value)); setUnit(0); setSelected([]); }}>{[1,2,3,4,5,6].map((item) => <option key={item} value={item}>{item}年级</option>)}</select></label>
      <label>册次<select value={term} onChange={(event) => { setTerm(event.target.value as "上" | "下"); setUnit(0); setSelected([]); }}><option>上</option><option>下</option></select></label>
      <label>单元<select value={unit} onChange={(event) => { setUnit(Number(event.target.value)); setSelected([]); }}><option value={0}>全部单元</option>{[1,2,3,4].map((item) => <option key={item} value={item}>Unit {item}</option>)}</select></label>
      <label>品类<select value={category} onChange={(event) => { setCategory(event.target.value); setSelected([]); }}><option>全部品类</option>{WORD_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select></label>
    </div>
    <label className="range-label"><span>计划词数 <strong>{Math.min(count, candidates.length)}</strong></span><input type="range" min={1} max={Math.max(1, Math.min(12, candidates.length))} value={Math.min(count, Math.max(1, candidates.length))} onChange={(event) => setCount(Number(event.target.value))} /></label>
    <label className="switch-row"><span><strong>手动选词</strong><small>从筛选结果中逐个挑选</small></span><input type="checkbox" checked={manual} onChange={(event) => { setManual(event.target.checked); setSelected(event.target.checked ? automatic : []); }} /></label>
    {manual && <div className="manual-words">{candidates.map((word) => { const checked = selected.includes(word.id); return <button className={checked ? "selected" : ""} type="button" key={word.id} onClick={() => setSelected((items) => checked ? items.filter((id) => id !== word.id) : [...items, word.id].slice(0, 50))}><span>{checked ? "✓" : "+"}</span><strong>{word.english}</strong><small>{word.chinese}</small></button>; })}</div>}
    {!candidates.length && <p className="empty-inline">当前条件下没有词汇，请换个范围。</p>}
    <div className="selection-preview"><span>今日计划</span><strong>{finalSelection.length} 个词</strong><small>{finalSelection.slice(0, 4).map((id) => WORDS_BY_ID.get(id)?.english).filter(Boolean).join(" · ")}{finalSelection.length > 4 ? " …" : ""}</small></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <button className="primary-button" type="button" disabled={busy || !finalSelection.length} onClick={() => void save()}>{busy ? "正在保存…" : current ? "保存调整" : "开始今天的计划"}</button>
  </section></div>;
}

function Practice({ plan, accent, startIndex, onClose, onChanged }: { plan: DailyPlan; accent: Accent; startIndex: number; onClose: () => void; onChanged: (completed: boolean) => void }) {
  const [index, setIndex] = useState(Math.min(startIndex, plan.words.length - 1));
  const [mode, setMode] = useState<AttemptMode>("spelling");
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<{ score: number; transcript?: string } | null>(null);
  const [listening, setListening] = useState(false);
  const [message, setMessage] = useState("");
  const recognitionRef = useRef<Recognition | null>(null);
  const progress = plan.words[index];
  const word = WORDS_BY_ID.get(progress.wordId)!;

  useEffect(() => () => recognitionRef.current?.abort?.(), []);
  function changeStep(nextIndex: number) {
    setIndex(nextIndex); setAnswer(""); setResult(null); setMessage("");
  }

  function changeMode(nextMode: AttemptMode) {
    setMode(nextMode); setAnswer(""); setResult(null); setMessage("");
  }

  async function submitAttempt(nextMode: AttemptMode, score: number, recognizedText?: string) {
    try {
      const data = await requestJson<{ completed: boolean }>("/api/attempt", { method: "POST", body: JSON.stringify({ planId: plan.id, wordId: word.id, mode: nextMode, score, recognizedText }) });
      onChanged(data.completed);
    } catch (reason) { setMessage(reason instanceof Error ? reason.message : "成绩暂时没有保存"); }
  }

  function checkSpelling() {
    if (!answer.trim()) { setMessage("先写下你的答案"); return; }
    const score = spellingScore(answer, word.english);
    setResult({ score }); setMessage("");
    void submitAttempt("spelling", score, answer);
  }

  function startReading() {
    const browserWindow = window as typeof window & { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
    const RecognitionClass = browserWindow.SpeechRecognition || browserWindow.webkitSpeechRecognition;
    if (!RecognitionClass) {
      setMessage("当前浏览器不支持语音识别。请在 iPhone 或 iPad 的 Safari 中使用朗读练习。"); return;
    }
    try {
      const recognition = new RecognitionClass();
      recognitionRef.current = recognition;
      recognition.lang = accent; recognition.interimResults = false; recognition.maxAlternatives = 1;
      recognition.onresult = (event) => {
        const first = event.results[0]?.[0];
        const transcript = first?.transcript || "";
        const score = readingScore(transcript, word.english, first?.confidence);
        setListening(false);
        if (score == null) { setMessage("没有听清楚，请靠近麦克风再读一次。"); return; }
        setResult({ score, transcript }); setMessage("");
        void submitAttempt("reading", score, transcript);
      };
      recognition.onerror = (event) => {
        setListening(false);
        if (event.error === "not-allowed" || event.error === "service-not-allowed") setMessage("麦克风未开启。请到“设置 > Safari > 麦克风”允许访问；如果仍不可用，请确认 Siri 已开启。");
        else if (event.error === "no-speech") setMessage("没有听到声音，不记失败成绩，请再读一次。");
        else setMessage("没有识别到可靠结果。请确认网络和 Siri 可用后重试。");
      };
      recognition.onend = () => setListening(false);
      setResult(null); setMessage(""); setListening(true); recognition.start();
    } catch { setListening(false); setMessage("语音识别暂时无法启动。请确认 Safari 已获得麦克风权限，并开启 Siri。"); }
  }

  return <div className="practice-screen">
    <header className="practice-header"><button className="close-button" type="button" onClick={onClose} aria-label="退出练习">×</button><div><span>今日练习</span><strong>{index + 1} / {plan.words.length}</strong></div><span className="header-spacer" /></header>
    <div className="practice-progress"><span style={{ width: `${(index + 1) / plan.words.length * 100}%` }} /></div>
    <div className="mode-switch"><button className={mode === "spelling" ? "active" : ""} type="button" onClick={() => changeMode("spelling")}>中文默写</button><button className={mode === "reading" ? "active" : ""} type="button" onClick={() => changeMode("reading")}>朗读练习</button></div>
    <main className="practice-main">
      {mode === "spelling" ? <>
        <p className="practice-prompt">根据中文，拼出英文单词</p><div className="meaning-card"><span>中文释义</span><strong>{word.chinese}</strong><small>{sourceLabel(word)}</small></div>
        <label className="answer-field">你的拼写<input value={answer} onChange={(event) => { setAnswer(event.target.value); setResult(null); }} onKeyDown={(event) => { if (event.key === "Enter") checkSpelling(); }} autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="在这里输入英文" /></label>
        {result && <div className={`score-card ${result.score === 100 ? "pass" : "retry"}`}><div><span>{result.score === 100 ? "完全正确" : "再接近一点"}</span><strong>{result.score}<small>分</small></strong></div>{result.score < 100 && <p className="letter-diff">正确答案：{answerDiff(answer, word.english).map((item, letterIndex) => <i className={item.correct ? "correct" : "wrong"} key={`${item.letter}-${letterIndex}`}>{item.letter}</i>)}</p>}</div>}
        <button className="primary-button" type="button" onClick={checkSpelling}>{result ? "再试一次" : "检查拼写"}</button>
      </> : <>
        <p className="practice-prompt">先听示范，再清楚地读出单词</p><div className="reading-word-card"><span>{word.chinese}</span><strong>{word.english}</strong><small>{sourceLabel(word)}</small><div><SpeakerButton word={word.english} accent={accent} /><SpeakerButton word={word.english} accent={accent} slow /></div></div>
        <button className={`mic-button ${listening ? "listening" : ""}`} type="button" onClick={startReading} disabled={listening}><span className="mic-shape" aria-hidden="true" />{listening ? "正在听…" : "按住节奏，读一次"}</button>
        {result && <div className={`score-card ${result.score >= 90 ? "pass" : "retry"}`}><div><span>语音识别匹配分</span><strong>{result.score}<small>分</small></strong></div><p>识别为：{result.transcript}</p><small>此分数表示浏览器识别文本与目标词的匹配程度，不是专业发音诊断。</small></div>}
      </>}
      {message && <p className="practice-message" role="alert">{message}</p>}
    </main>
    <footer className="practice-footer"><button type="button" disabled={index === 0} onClick={() => changeStep(index - 1)}>上一个</button><div>{plan.words.map((_, itemIndex) => <i className={itemIndex === index ? "active" : ""} key={itemIndex} />)}</div><button type="button" disabled={index === plan.words.length - 1} onClick={() => changeStep(index + 1)}>下一个</button></footer>
  </div>;
}

function LibraryView({ accent }: { accent: Accent }) {
  const [sort, setSort] = useState<SortMode>("textbook");
  const [search, setSearch] = useState("");
  const [grade, setGrade] = useState(0);
  const [term, setTerm] = useState("全部");
  const [unit, setUnit] = useState(0);
  const [category, setCategory] = useState("全部品类");
  const [limit, setLimit] = useState(40);
  const visible = useMemo(() => {
    const query = normalizeAnswer(search);
    let words = WORDS.filter((word) => (!grade || word.grade === grade) && (term === "全部" || word.term === term) && (!unit || word.unit === unit) && (category === "全部品类" || word.primaryCategory === category) && (!query || normalizeAnswer(`${word.english} ${word.chinese}`).includes(query)));
    if (sort !== "textbook") words = mergeWords(words);
    return words.sort((a, b) => sort === "az" ? a.english.localeCompare(b.english, "en") : sort === "category" ? a.primaryCategory.localeCompare(b.primaryCategory, "zh-CN") || a.english.localeCompare(b.english, "en") : a.grade - b.grade || (a.term === b.term ? 0 : a.term === "上" ? -1 : 1) || a.unit - b.unit || a.lessonOrder - b.lessonOrder);
  }, [sort, search, grade, term, unit, category]);

  return <div className="view library-view"><header className="page-header"><div><span className="section-kicker">覆盖 1–6 年级上下册</span><h1>单词图书馆</h1></div><span className="word-total">{visible.length}<small>条</small></span></header>
    <div className="search-box"><span aria-hidden="true" /><input type="search" value={search} onChange={(event) => { setSearch(event.target.value); setLimit(40); }} placeholder="搜索英文或中文" aria-label="搜索单词" /></div>
    <div className="sort-tabs" role="tablist" aria-label="排序方式"><button className={sort === "textbook" ? "active" : ""} onClick={() => setSort("textbook")}>教材顺序</button><button className={sort === "az" ? "active" : ""} onClick={() => setSort("az")}>A–Z</button><button className={sort === "category" ? "active" : ""} onClick={() => setSort("category")}>词汇品类</button></div>
    <div className="filter-row">
      <select aria-label="年级" value={grade} onChange={(event) => setGrade(Number(event.target.value))}><option value={0}>全部年级</option>{[1,2,3,4,5,6].map((item) => <option key={item} value={item}>{item}年级</option>)}</select>
      <select aria-label="册次" value={term} onChange={(event) => setTerm(event.target.value)}><option>全部</option><option>上</option><option>下</option></select>
      <select aria-label="单元" value={unit} onChange={(event) => setUnit(Number(event.target.value))}><option value={0}>全部单元</option>{[1,2,3,4].map((item) => <option value={item} key={item}>Unit {item}</option>)}</select>
      <select aria-label="品类" value={category} onChange={(event) => setCategory(event.target.value)}><option>全部品类</option>{WORD_CATEGORIES.map((item) => <option key={item}>{item}</option>)}</select>
    </div>
    <div className="word-grid">{visible.slice(0, limit).map((word) => {
      const occurrences = "occurrences" in word ? word.occurrences as WordLexeme[] : [word];
      return <article className="word-card" key={`${word.id}-${sort}`}><div className="word-card-top"><span className="category-chip">{word.primaryCategory}</span><span className="review-chip">待校对</span></div><h2>{word.english}</h2><p>{word.chinese}</p><div className="source-list">{occurrences.slice(0, 2).map((item) => <span key={item.id}>{sourceLabel(item)}</span>)}{occurrences.length > 2 && <span>另 {occurrences.length - 2} 处</span>}</div><div className="word-actions"><SpeakerButton word={word.english} accent={accent} /><SpeakerButton word={word.english} accent={accent} slow /></div></article>;
    })}</div>
    {!visible.length && <div className="empty-search"><span>Aa</span><h2>没有找到匹配的词</h2><p>试试减少筛选条件，或换一个关键词。</p></div>}
    {limit < visible.length && <button className="load-more" type="button" onClick={() => setLimit(limit + 40)}>再显示 {Math.min(40, visible.length - limit)} 条</button>}
    <p className="audit-note">当前为 12 册首批审核词表，共 {WORDS.length} 条。正式扩充前，所有词条都保持“待校对”标记。</p>
  </div>;
}

function CalendarView({ checkins }: { checkins: Checkin[] }) {
  const now = new Date(); const year = now.getFullYear(); const month = now.getMonth();
  const firstDay = new Date(year, month, 1).getDay(); const days = new Date(year, month + 1, 0).getDate();
  const completed = new Set(checkins.map((item) => item.date));
  const dateKey = (day: number) => `${year}-${String(month + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return <div className="view calendar-view"><header className="page-header"><div><span className="section-kicker">每一次完成都算数</span><h1>学习打卡</h1></div></header>
    <section className="streak-card"><span className="streak-ring"><strong>{streakFrom(checkins)}</strong><small>天</small></span><div><span>当前连续学习</span><h2>让小习惯慢慢长大</h2><p>只有计划内所有词都达到默写 100 分、朗读匹配至少 90 分，才会自动点亮当天。</p></div></section>
    <section className="calendar-card"><div className="calendar-title"><h2>{year}年{month + 1}月</h2><span>本月 {Array.from({ length: days }, (_, index) => completed.has(dateKey(index + 1))).filter(Boolean).length} 次</span></div><div className="week-row">{["日","一","二","三","四","五","六"].map((item) => <span key={item}>{item}</span>)}</div><div className="month-grid">{Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: days }, (_, index) => { const day = index + 1; const done = completed.has(dateKey(day)); const today = day === now.getDate(); return <span className={`${done ? "done" : ""} ${today ? "today" : ""}`} key={day}>{done ? <i>✓</i> : day}<small>{done ? day : ""}</small></span>; })}</div><div className="calendar-legend"><span><i className="legend-done" />已完成</span><span><i className="legend-today" />今天</span></div></section>
    <section className="rule-card"><span>100 / 90</span><div><h2>清晰、可解释的达标线</h2><p>默写必须完全正确；朗读分仅代表 Safari 识别文字与目标词的匹配度。</p></div></section>
  </div>;
}

function SettingsView({ profile, onProfile, onCode, onLogout }: { profile: Profile; onProfile: (profile: Profile) => void; onCode: (code: string) => void; onLogout: () => void }) {
  const [nickname, setNickname] = useState(profile.nickname); const [busy, setBusy] = useState(false); const [message, setMessage] = useState("");
  async function update(next: { nickname?: string; accent?: Accent }) {
    setBusy(true); setMessage("");
    try { const data = await requestJson<{ profile: Profile }>("/api/session", { method: "PATCH", body: JSON.stringify({ nickname, accent: profile.accent, ...next }) }); onProfile(data.profile); setNickname(data.profile.nickname); setMessage("已保存"); }
    catch (reason) { setMessage(reason instanceof Error ? reason.message : "保存失败"); } finally { setBusy(false); }
  }
  function exportCsv() {
    const escape = (value: string) => `"${value.replace(/"/g, '""')}"`;
    const rows = [["稳定ID","英文","中文","年级","册次","单元","课内顺序","主分类","标签","教材版本","公开来源","校对状态"], ...WORDS.map((word) => [word.id, word.english, word.chinese, String(word.grade), word.term, String(word.unit), String(word.lessonOrder), word.primaryCategory, word.tags.join("|"), word.textbookVersion, word.publicSources.join("|"), word.reviewStatus === "reviewed" ? "已校对" : "待校对"])];
    const blob = new Blob(["\uFEFF" + rows.map((row) => row.map(escape).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const link = document.createElement("a"); link.href = url; link.download = "词芽-教材词汇审核表.csv"; link.click(); URL.revokeObjectURL(url);
  }
  return <div className="view settings-view"><header className="page-header"><div><span className="section-kicker">学习偏好与数据</span><h1>设置</h1></div></header>
    <section className="settings-card"><h2>学习档案</h2><label className="field-label">昵称<div className="inline-field"><input value={nickname} onChange={(event) => setNickname(event.target.value)} maxLength={16} /><button type="button" disabled={busy || nickname.trim() === profile.nickname} onClick={() => void update({ nickname })}>保存</button></div></label><div className="setting-row"><span><strong>示范发音</strong><small>朗读和语音识别使用同一种口音</small></span><div className="accent-switch"><button className={profile.accent === "en-US" ? "active" : ""} onClick={() => void update({ accent: "en-US" })}>美式</button><button className={profile.accent === "en-GB" ? "active" : ""} onClick={() => void update({ accent: "en-GB" })}>英式</button></div></div>{message && <p className="setting-message">{message}</p>}</section>
    <section className="settings-card"><h2>家庭学习码</h2><p>同一学习码可在多个家庭设备同步计划、成绩和打卡。更换后，旧码和其他设备上的旧会话会立即失效。</p><button className="secondary-button wide" type="button" onClick={async () => { if (!window.confirm("确定更换学习码吗？旧码会立即失效。")) return; const data = await requestJson<{ learningCode: string }>("/api/session", { method: "POST", body: JSON.stringify({ action: "rotate" }) }); onCode(data.learningCode); }}>更换学习码</button><small className="warning-copy">如果学习码丢失且所有设备均已退出，将无法找回这份学习记录。</small></section>
    <section className="settings-card"><h2>教材词表审核</h2><p>当前收录的是覆盖 12 册的首批审核数据，所有词条均为“待校对”。CSV 包含来源、位置和分类，可逐条确认后再扩充为正式全量词库。</p><button className="secondary-button wide" type="button" onClick={exportCsv}>下载词汇审核表 CSV</button><div className="source-links"><a href="https://www.moe.gov.cn/ewebeditor/uploadfile/2014/06/03/20140603103216574.pdf" target="_blank" rel="noreferrer">教材版本依据 ↗</a><a href="https://webkit.org/blog/11648/new-webkit-features-in-safari-14-1/" target="_blank" rel="noreferrer">Safari 语音能力说明 ↗</a></div></section>
    <section className="settings-card privacy-card"><h2>隐私说明</h2><ul><li>不收集真实姓名、邮箱或录音</li><li>只保存昵称、计划、分数、识别文本和完成时间</li><li>朗读音频只在设备上即时识别，不会上传保存</li></ul></section>
    <button className="logout-button" type="button" onClick={onLogout}>退出这台设备</button>
  </div>;
}

export default function StudyApp() {
  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [plan, setPlan] = useState<DailyPlan | null>(null);
  const [checkins, setCheckins] = useState<Checkin[]>([]);
  const [tab, setTab] = useState<Tab>("today");
  const [showBuilder, setShowBuilder] = useState(false);
  const [practiceIndex, setPracticeIndex] = useState<number | null>(null);
  const [revealedCode, setRevealedCode] = useState("");

  const refresh = useCallback(async () => {
    if (!profile) return;
    const [planData, calendarData] = await Promise.all([
      requestJson<{ plan: DailyPlan | null }>("/api/plan"), requestJson<{ checkins: Checkin[] }>("/api/calendar"),
    ]);
    setPlan(planData.plan); setCheckins(calendarData.checkins);
  }, [profile]);

  useEffect(() => {
    requestJson<{ profile: Profile }>("/api/session").then((data) => setProfile(data.profile)).catch(() => setProfile(null)).finally(() => setLoading(false));
  }, []);
  useEffect(() => {
    if (!profile) return;
    Promise.all([
      requestJson<{ plan: DailyPlan | null }>("/api/plan"), requestJson<{ checkins: Checkin[] }>("/api/calendar"),
    ]).then(([planData, calendarData]) => { setPlan(planData.plan); setCheckins(calendarData.checkins); }).catch(() => undefined);
  }, [profile]);

  if (loading) return <LoadingScreen />;
  if (!profile) return <Welcome onReady={(nextProfile, code) => { setProfile(nextProfile); if (code) setRevealedCode(code); }} />;

  return <div className="app-shell">
    <aside className="tablet-sidebar"><Brand /><nav>{TAB_LABELS.map((item) => <button className={tab === item.id ? "active" : ""} type="button" key={item.id} onClick={() => setTab(item.id)}><span>{item.mark}</span>{item.label}</button>)}</nav><p>每天一点<br />单词发芽</p></aside>
    <main className="content-shell">
      {tab === "today" && <TodayView profile={profile} plan={plan} checkins={checkins} onBuild={() => setShowBuilder(true)} onPractice={(index = 0) => setPracticeIndex(index)} />}
      {tab === "library" && <LibraryView accent={profile.accent} />}
      {tab === "calendar" && <CalendarView checkins={checkins} />}
      {tab === "settings" && <SettingsView profile={profile} onProfile={setProfile} onCode={setRevealedCode} onLogout={async () => { await fetch("/api/session", { method: "DELETE" }); setProfile(null); setPlan(null); setTab("today"); }} />}
    </main>
    <nav className="bottom-nav" aria-label="主导航">{TAB_LABELS.map((item) => <button className={tab === item.id ? "active" : ""} type="button" key={item.id} onClick={() => setTab(item.id)}><span>{item.mark}</span>{item.label}</button>)}</nav>
    {showBuilder && <PlanBuilder current={plan} onClose={() => setShowBuilder(false)} onSaved={(nextPlan) => { setPlan(nextPlan); setShowBuilder(false); }} />}
    {practiceIndex != null && plan && <Practice plan={plan} accent={profile.accent} startIndex={practiceIndex} onClose={() => { setPracticeIndex(null); void refresh(); }} onChanged={(completed) => { if (completed) void refresh(); }} />}
    {revealedCode && <CodeReveal code={revealedCode} onClose={() => setRevealedCode("")} />}
  </div>;
}
