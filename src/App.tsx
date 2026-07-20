import { useDeferredValue, useEffect, useMemo, useRef, useState } from "react";
import { answerDiff, beijingDate, normalizeAnswer, spellingScore } from "./learning-utils";
import {
  applySettings,
  activeExtraPlan,
  clearLocalState,
  createInitialState,
  DAILY_COUNTS,
  encouragementFor,
  ensurePlanForDate,
  extraPassedCount,
  loadLocalState,
  MAX_EXTRA_WORDS,
  nextExtraCount,
  recordExtraAttempt,
  recordReviewAttempt,
  recordSpellingAttempt,
  saveLocalState,
  startExtraPlan,
  streakFromCheckins,
  type DailyCount,
  type LearningSettings,
  type LocalDailyPlan,
  type LocalExtraPlan,
  type LocalLearningState,
  type LocalReviewPlan,
} from "./local-learning";
import type { Term, WordLexeme } from "./types";
import { WORDS, WORDS_BY_ID, wordsForVolume } from "./words";

type Tab = "today" | "library" | "records";
type PracticePhase = "learn" | "spell";
type PracticeMode = "daily" | "review" | "extra";
type PracticeRoute = { mode: PracticeMode; index: number; planId?: string };

const NAV_ITEMS: Array<{ id: Tab; mark: string; label: string }> = [
  { id: "today", mark: "今", label: "今日" },
  { id: "library", mark: "词", label: "词库" },
  { id: "records", mark: "记", label: "记录" },
];

function formatChineseDate() {
  return new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "long",
    day: "numeric",
    weekday: "short",
  }).format(new Date());
}

function sourceLabel(word: WordLexeme) {
  return `${word.grade}年级${word.term}册 · Unit ${word.unit}`;
}

function speak(word: string) {
  if (!("speechSynthesis" in window)) return false;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(word);
  utterance.lang = "en-US";
  utterance.rate = 0.86;
  const voices = window.speechSynthesis.getVoices();
  utterance.voice = voices.find((voice) => voice.lang === "en-US")
    || voices.find((voice) => voice.lang.startsWith("en"))
    || null;
  window.speechSynthesis.speak(utterance);
  return true;
}

function Brand() {
  return <div className="brand" aria-label="词芽"><span className="brand-sprout" aria-hidden="true" /><strong>词芽</strong></div>;
}

function SpeakerButton({ word, onUnavailable }: { word: string; onUnavailable: () => void }) {
  const [playing, setPlaying] = useState(false);
  return <button
    className={`speaker-button ${playing ? "playing" : ""}`}
    type="button"
    aria-label={`播放 ${word} 的美式发音`}
    onClick={(event) => {
      event.stopPropagation();
      if (!speak(word)) { onUnavailable(); return; }
      setPlaying(true);
      window.setTimeout(() => setPlaying(false), 900);
    }}
  ><span className="speaker-mark" aria-hidden="true">听</span><span>美式发音</span></button>;
}

function CountPicker({ value, onChange }: { value: DailyCount; onChange: (value: DailyCount) => void }) {
  return <fieldset className="count-picker">
    <legend>每日词数</legend>
    <div>{DAILY_COUNTS.map((count) => <button
      className={value === count ? "active" : ""}
      type="button"
      aria-pressed={value === count}
      key={count}
      onClick={() => onChange(count)}
    >{count}<small>词</small></button>)}</div>
  </fieldset>;
}

function SetupScreen({ onSave }: { onSave: (settings: LearningSettings) => void }) {
  const [grade, setGrade] = useState(1);
  const [term, setTerm] = useState<Term>("上");
  const [dailyCount, setDailyCount] = useState<DailyCount>(5);
  return <main className="setup-shell">
    <section className="setup-card">
      <div className="setup-art" aria-hidden="true"><span>Aa</span><i /></div>
      <Brand />
      <p className="eyebrow">本机轻量学习版</p>
      <h1>每天一点，<br />单词发芽</h1>
      <p className="setup-copy">只选一次学习范围，以后打开链接就会自动接着上次的进度。</p>
      <div className="setup-fields">
        <label>年级<select value={grade} onChange={(event) => setGrade(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map((item) => <option value={item} key={item}>{item}年级</option>)}</select></label>
        <fieldset className="term-picker"><legend>册次</legend><div><button className={term === "上" ? "active" : ""} type="button" aria-pressed={term === "上"} onClick={() => setTerm("上")}>上册</button><button className={term === "下" ? "active" : ""} type="button" aria-pressed={term === "下"} onClick={() => setTerm("下")}>下册</button></div></fieldset>
        <CountPicker value={dailyCount} onChange={setDailyCount} />
      </div>
      <button className="primary-button" type="button" onClick={() => onSave({ grade, term, dailyCount })}>生成今天的计划</button>
      <p className="local-note"><span aria-hidden="true">✓</span>进度只保存在这台设备的当前浏览器中</p>
    </section>
  </main>;
}

function SettingsSheet({
  state,
  date,
  onClose,
  onSave,
  onReset,
}: {
  state: LocalLearningState;
  date: string;
  onClose: () => void;
  onSave: (settings: LearningSettings) => void;
  onReset: () => void;
}) {
  const initial = state.settings!;
  const [grade, setGrade] = useState(initial.grade);
  const [term, setTerm] = useState<Term>(initial.term);
  const [dailyCount, setDailyCount] = useState<DailyCount>(initial.dailyCount);
  const closeRef = useRef<HTMLButtonElement>(null);
  const locked = Boolean(
    state.plans[date]?.startedAt
    || state.plans[date]?.completedAt
    || state.reviewPlans[date]?.startedAt,
  );
  useEffect(() => { closeRef.current?.focus(); }, []);
  return <div className="sheet-backdrop" role="presentation" onMouseDown={(event) => { if (event.currentTarget === event.target) onClose(); }}>
    <section className="settings-sheet" role="dialog" aria-modal="true" aria-labelledby="settings-title">
      <div className="sheet-handle" aria-hidden="true" />
      <header><div><p className="eyebrow">学习范围</p><h2 id="settings-title">调整计划设置</h2></div><button ref={closeRef} className="icon-button" type="button" onClick={onClose} aria-label="关闭设置">×</button></header>
      <div className="settings-fields">
        <label>年级<select value={grade} onChange={(event) => setGrade(Number(event.target.value))}>{[1, 2, 3, 4, 5, 6].map((item) => <option value={item} key={item}>{item}年级</option>)}</select></label>
        <fieldset className="term-picker"><legend>册次</legend><div><button className={term === "上" ? "active" : ""} type="button" aria-pressed={term === "上"} onClick={() => setTerm("上")}>上册</button><button className={term === "下" ? "active" : ""} type="button" aria-pressed={term === "下"} onClick={() => setTerm("下")}>下册</button></div></fieldset>
        <CountPicker value={dailyCount} onChange={setDailyCount} />
      </div>
      <p className={`settings-hint ${locked ? "locked" : ""}`}>{locked ? "今天已经开始练习，本次修改将在明天生效。" : "今天还没有开始练习，保存后会立即更新今日计划。"}</p>
      <button className="primary-button" type="button" onClick={() => onSave({ grade, term, dailyCount })}>保存设置</button>
      <div className="storage-box"><strong>关于本机保存</strong><p>只要继续使用同一浏览器和同一网址，打开后就会自动恢复。清除网站数据后无法找回。</p></div>
      <button className="danger-button" type="button" onClick={onReset}>清除本机学习记录</button>
    </section>
  </div>;
}

function TodayView({
  state,
  date,
  onSettings,
  onPractice,
  onExtra,
}: {
  state: LocalLearningState;
  date: string;
  onSettings: () => void;
  onPractice: (mode: PracticeMode, index?: number, planId?: string) => void;
  onExtra: () => void;
}) {
  const plan = state.plans[date];
  const review = state.reviewPlans[date];
  const passed = plan?.wordIds.filter((id) => plan.progress[id]?.passed).length || 0;
  const percentage = plan?.wordIds.length ? Math.round(passed / plan.wordIds.length * 100) : 0;
  const reviewPassed = review?.wordIds.filter((id) => review.progress[id]?.passed).length || 0;
  const reviewPercentage = review?.wordIds.length ? Math.round(reviewPassed / review.wordIds.length * 100) : 0;
  const reviewPending = Boolean(review?.wordIds.length && !review.completedAt);
  const encouragement = encouragementFor(state, date);
  const nextIndex = plan ? Math.max(0, plan.wordIds.findIndex((id) => !plan.progress[id]?.passed)) : 0;
  const nextReviewIndex = review ? Math.max(0, review.wordIds.findIndex((id) => !review.progress[id]?.passed)) : 0;
  const extraPlan = activeExtraPlan(state, date);
  const extraPassed = extraPassedCount(state, date);
  const availableExtra = nextExtraCount(state, date, WORDS);
  return <div className="view today-view">
    <header className="topbar"><Brand /><button className="settings-button" type="button" onClick={onSettings}><span aria-hidden="true">调</span>学习设置</button></header>
    <div className="date-line"><span>{formatChineseDate()}</span><span className="local-badge"><i aria-hidden="true" />本机已保存</span></div>

    {encouragement ? <section className="celebration-card" aria-live="polite">
      <div className="celebration-sprout" aria-hidden="true"><i /><i /></div>
      <p className="eyebrow">今日打卡完成</p>
      <h1>{encouragement.headline}</h1>
      <p>{encouragement.detail}</p>
      <div className="celebration-stats"><span><strong>{encouragement.streak}</strong><small>连续天数</small></span><span><strong>{encouragement.masteredToday}</strong><small>今日掌握</small></span></div>
    </section> : <section className="hero-card">
      <div><p className="eyebrow">今天也稳稳向前</p><h1>{plan?.startedAt ? "继续完成今天的单词" : "准备好让单词发芽了吗？"}</h1><p>{plan ? `今天安排 ${plan.wordIds.length} 个词，按教材顺序慢慢掌握。` : "正在准备今天的学习内容。"}</p></div>
      <div className="progress-ring" style={{ "--progress": `${percentage * 3.6}deg` } as React.CSSProperties}><span><strong>{percentage}</strong><small>%</small></span></div>
    </section>}

    {Boolean(review?.wordIds.length) && <section className={`review-card ${review?.completedAt ? "completed" : ""}`}>
      <header className="section-header"><div><p className="eyebrow">历史抽查</p><h2>{review?.completedAt ? "今天的复习已完成" : "先检验真正记住的词"}</h2></div><span className="review-count">{review.wordIds.length}词</span></header>
      <p className="review-explainer">答题前不展示英文和发音；写错的词会在之后优先出现。</p>
      <div className="progress-track"><span style={{ width: `${reviewPercentage}%` }} /></div>
      <div className="compact-progress"><span>{reviewPassed} / {review.wordIds.length} 个已完成</span><span>{review.completedAt ? "复习完成" : "等待抽查"}</span></div>
      {!review.completedAt && <button className="secondary-button review-button" type="button" onClick={() => onPractice("review", nextReviewIndex)}>{review.startedAt ? "继续历史抽查" : "开始历史抽查"}</button>}
    </section>}

    <section className="plan-card">
      <header className="section-header"><div><p className="eyebrow">今日计划</p><h2>{plan?.completedAt ? "全部默写正确" : `${passed} / ${plan?.wordIds.length || 0} 个已掌握`}</h2></div><span className="plan-count">{plan?.wordIds.length || 0}词</span></header>
      <div className="progress-track"><span style={{ width: `${percentage}%` }} /></div>
      <div className="today-words">{plan?.wordIds.map((id, index) => {
        const word = WORDS_BY_ID.get(id);
        const done = plan.progress[id]?.passed;
        return word ? <button type="button" key={id} onClick={() => onPractice("daily", index)} disabled={Boolean(plan.completedAt) || reviewPending}>
          <span className={`word-index ${done ? "done" : ""}`}>{done ? "✓" : String(index + 1).padStart(2, "0")}</span>
          <span><strong>{word.english}</strong><small>{word.chinese}</small></span>
          <span className={`word-state ${done ? "done" : ""}`}>{done ? "已掌握" : "待默写"}</span>
        </button> : null;
      })}</div>
      {!plan?.completedAt && <button className="primary-button" type="button" disabled={!plan || reviewPending} onClick={() => onPractice("daily", nextIndex)}>{reviewPending ? "先完成历史抽查" : plan?.startedAt ? "继续默写" : "开始学习"}</button>}
    </section>

    {Boolean(state.checkins[date]) && <section className="extra-card">
      <header className="section-header"><div><p className="eyebrow">今日加练</p><h2>{extraPassed ? `已经多掌握 ${extraPassed} 个词` : "状态不错，再向前学一点"}</h2></div><span className="extra-count">最多{MAX_EXTRA_WORDS}词</span></header>
      <p>加练只推进教材进度，不会提前生成明天或其他日期的打卡。</p>
      <div className="extra-meter"><span style={{ width: `${Math.min(100, extraPassed / MAX_EXTRA_WORDS * 100)}%` }} /></div>
      <div className="compact-progress"><span>今日加练 {extraPassed} / {MAX_EXTRA_WORDS}</span><span>{extraPlan ? "有一组待完成" : availableExtra ? "可以继续" : "今日已完成"}</span></div>
      {(extraPlan || availableExtra > 0) && <button className="secondary-button" type="button" onClick={onExtra}>{extraPlan ? "继续今日加练" : `再学 ${availableExtra} 个词`}</button>}
    </section>}

    <section className="tip-card"><span aria-hidden="true">i</span><div><strong>先复习，再学习</strong><p>历史抽查和今日计划全部完成后按实际日期打卡；打卡后仍可选择加练。</p></div></section>
  </div>;
}

function LibraryView({ settings, onUnavailable }: { settings: LearningSettings; onUnavailable: () => void }) {
  const [search, setSearch] = useState("");
  const [scope, setScope] = useState<"current" | "all">("current");
  const [visibleCount, setVisibleCount] = useState(48);
  const deferredSearch = useDeferredValue(search);
  const words = useMemo(() => {
    const query = normalizeAnswer(deferredSearch);
    const source = scope === "current"
      ? wordsForVolume(settings.grade, settings.term)
      : [...WORDS].sort((left, right) => left.grade - right.grade
        || Number(left.term === "下") - Number(right.term === "下")
        || left.unit - right.unit
        || left.lessonOrder - right.lessonOrder);
    return source
      .filter((word) => !query || normalizeAnswer(`${word.english} ${word.chinese}`).includes(query));
  }, [deferredSearch, scope, settings.grade, settings.term]);
  useEffect(() => { setVisibleCount(48); }, [deferredSearch, scope]);
  const visibleWords = words.slice(0, visibleCount);
  return <div className="view library-view">
    <header className="page-header"><div><p className="eyebrow">{scope === "current" ? `${settings.grade}年级${settings.term}册 · 教材顺序` : "1–6年级 · 全部12册"}</p><h1>单词图书馆</h1></div><span className="total-pill"><strong>{words.length}</strong>词</span></header>
    <div className="library-scope" role="group" aria-label="词库浏览范围">
      <button className={scope === "current" ? "active" : ""} type="button" aria-pressed={scope === "current"} onClick={() => setScope("current")}>当前册</button>
      <button className={scope === "all" ? "active" : ""} type="button" aria-pressed={scope === "all"} onClick={() => setScope("all")}>全部词汇</button>
    </div>
    <label className="search-box"><span aria-hidden="true" /><span className="sr-only">搜索英文或中文</span><input type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="搜索英文或中文" /></label>
    <div className="word-list">{visibleWords.map((word, index) => <article className="library-card" key={word.id}>
      <span className="library-order">{String(index + 1).padStart(2, "0")}</span>
      <div><h2>{word.english}</h2><p>{word.chinese}</p><small>{sourceLabel(word)}</small></div>
      <SpeakerButton word={word.english} onUnavailable={onUnavailable} />
    </article>)}</div>
    {!words.length && <section className="empty-card"><span>Aa</span><h2>没有找到匹配的词</h2><p>换一个英文或中文关键词试试。</p></section>}
    {visibleCount < words.length && <button className="load-more-button" type="button" onClick={() => setVisibleCount((count) => count + 48)}>继续浏览后面的单词</button>}
    <p className="audit-note">当前为覆盖12册的首批144条体验词汇，均保持“待校对”状态。</p>
  </div>;
}

function RecordsView({ state, date }: { state: LocalLearningState; date: string }) {
  const [year, month] = date.split("-").map(Number);
  const firstDay = new Date(Date.UTC(year, month - 1, 1)).getUTCDay();
  const days = new Date(Date.UTC(year, month, 0)).getUTCDate();
  const todayDay = Number(date.slice(-2));
  const streak = streakFromCheckins(state.checkins, date);
  const completedThisMonth = Object.keys(state.checkins).filter((item) => item.startsWith(`${year}-${String(month).padStart(2, "0")}-`)).length;
  const keyFor = (day: number) => `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return <div className="view records-view">
    <header className="page-header"><div><p className="eyebrow">每一次完成都算数</p><h1>学习记录</h1></div></header>
    <section className="streak-card"><span className="streak-number"><strong>{streak}</strong><small>天</small></span><div><p>当前连续学习</p><h2>{streak ? "小习惯正在慢慢长大" : "完成今天的计划，点亮第一天"}</h2><small>默写全部正确后自动记录，不需要手动打卡。</small></div></section>
    <section className="calendar-card"><header><h2>{year}年{month}月</h2><span>本月 {completedThisMonth} 次</span></header>
      <div className="week-row">{["日", "一", "二", "三", "四", "五", "六"].map((item) => <span key={item}>{item}</span>)}</div>
      <div className="month-grid">{Array.from({ length: firstDay }, (_, index) => <span key={`blank-${index}`} />)}{Array.from({ length: days }, (_, index) => {
        const day = index + 1;
        const done = Boolean(state.checkins[keyFor(day)]);
        const today = day === todayDay;
        return <span className={`${done ? "done" : ""} ${today ? "today" : ""}`} aria-label={`${month}月${day}日${done ? "已打卡" : "未打卡"}`} key={day}>{done ? <><i aria-hidden="true">✓</i><small>{day}</small></> : day}</span>;
      })}</div>
      <div className="calendar-legend"><span><i className="legend-done" />已完成</span><span><i className="legend-today" />今天</span></div>
    </section>
    <section className="storage-reminder"><strong>进度保存在当前浏览器</strong><p>请始终使用同一个网址打开。无痕模式、清除网站数据或更换域名都会导致记录无法恢复。</p></section>
  </div>;
}

type ActivePracticePlan = LocalDailyPlan | LocalReviewPlan | LocalExtraPlan;

function PracticeScreen({
  mode,
  plan,
  startIndex,
  state,
  date,
  extraPlanId,
  onState,
  onClose,
}: {
  mode: PracticeMode;
  plan: ActivePracticePlan;
  startIndex: number;
  state: LocalLearningState;
  date: string;
  extraPlanId?: string;
  onState: (state: LocalLearningState) => void;
  onClose: () => void;
}) {
  const [index, setIndex] = useState(Math.min(startIndex, plan.wordIds.length - 1));
  const [phase, setPhase] = useState<PracticePhase>(mode === "review" ? "spell" : "learn");
  const [answer, setAnswer] = useState("");
  const [result, setResult] = useState<{ score: number; answer: string } | null>(null);
  const [message, setMessage] = useState("");
  const answerRef = useRef<HTMLInputElement>(null);
  const word = WORDS_BY_ID.get(plan.wordIds[index])!;
  const currentProgress = plan.progress[word.id];
  const passed = currentProgress?.passed;
  const encouragement = encouragementFor(state, date);
  const modeLabel = mode === "review" ? "历史抽查" : mode === "extra" ? "今日加练" : "今日学习";

  function moveTo(nextIndex: number) {
    setIndex(nextIndex);
    setPhase(mode === "review" ? "spell" : "learn");
    setAnswer("");
    setResult(null);
    setMessage("");
    if (mode === "review") window.setTimeout(() => answerRef.current?.focus(), 0);
  }

  function beginSpelling() {
    setPhase("spell");
    setAnswer("");
    setResult(null);
    setMessage("");
    window.setTimeout(() => answerRef.current?.focus(), 0);
  }

  function checkAnswer() {
    if (!answer.trim()) { setMessage("先写下你的答案"); answerRef.current?.focus(); return; }
    const score = spellingScore(answer, word.english);
    const next = mode === "review"
      ? recordReviewAttempt(state, date, word.id, score, WORDS)
      : mode === "extra" && extraPlanId
        ? recordExtraAttempt(state, date, extraPlanId, word.id, score, WORDS)
        : recordSpellingAttempt(state, date, word.id, score, WORDS);
    onState(next);
    setResult({ score, answer });
    setMessage("");
  }

  const nextPendingIndex = plan.wordIds.findIndex((id, itemIndex) => itemIndex > index && !plan.progress[id]?.passed);
  const completion = mode === "review"
    ? { eyebrow: "历史抽查完成", title: "旧单词也记得很牢！", detail: "写错过的词会在之后优先安排复习。", action: "继续今日学习" }
    : mode === "extra"
      ? { eyebrow: "今日加练完成", title: "状态真不错，又向前一步！", detail: "加练已计入教材进度，但不会预支未来日期的打卡。", action: "查看今日成果" }
      : encouragement
        ? { eyebrow: "自动打卡成功", title: encouragement.headline, detail: encouragement.detail, action: "查看今日成果" }
        : { eyebrow: "今日单词完成", title: "今天的单词都写对了！", detail: "完成历史抽查后即可获得今天的打卡。", action: "返回今日计划" };
  return <div className="practice-screen">
    <header className="practice-header"><button className="icon-button" type="button" onClick={onClose} aria-label="退出练习">×</button><div><span>{modeLabel}</span><strong>{index + 1} / {plan.wordIds.length}</strong></div><span className="header-spacer" /></header>
    <div className="practice-progress"><span style={{ width: `${(index + 1) / plan.wordIds.length * 100}%` }} /></div>
    {plan.completedAt ? <main className="practice-complete" aria-live="polite"><div className="large-sprout" aria-hidden="true"><i /><i /></div><p className="eyebrow">{completion.eyebrow}</p><h1>{completion.title}</h1><p>{completion.detail}</p><button className="primary-button" type="button" onClick={onClose}>{completion.action}</button></main> : <main className="practice-main">
      <p className="practice-step">{mode === "review" ? "不看提示，根据中文直接默写" : phase === "learn" ? "先看词、听发音" : "根据中文，拼出英文单词"}</p>
      {phase === "learn" ? <section className="learn-card">
        <span>{word.chinese}</span><h1>{word.english}</h1><small>{sourceLabel(word)}</small>
        <SpeakerButton word={word.english} onUnavailable={() => setMessage("当前设备无法播放发音，你仍然可以继续默写。")}/>
        {passed && <p className="already-passed">这个词今天已经默写正确</p>}
      </section> : <>
        <section className="meaning-card"><span>{mode === "review" ? "历史词汇抽查" : "中文释义"}</span><h1>{word.chinese}</h1><small>{sourceLabel(word)}</small></section>
        <label className="answer-field"><span>你的拼写</span><input ref={answerRef} value={answer} onChange={(event) => { setAnswer(event.target.value); setResult(null); setMessage(""); }} onKeyDown={(event) => { if (event.key === "Enter") checkAnswer(); }} autoCapitalize="none" autoComplete="off" autoCorrect="off" spellCheck={false} placeholder="在这里输入英文" /></label>
        {result && <section className={`score-card ${result.score === 100 ? "pass" : "retry"}`} aria-live="polite"><header><span>{result.score === 100 ? "完全正确" : "再接近一点"}</span><strong>{result.score}<small>分</small></strong></header>{(result.score < 100 || mode === "review") && <><p>正确答案</p><div className="letter-diff" aria-label={`正确答案 ${word.english}`}>{answerDiff(result.answer, word.english).map((item, letterIndex) => <i className={item.correct ? "correct" : "wrong"} key={`${item.letter}-${letterIndex}`}>{item.letter}</i>)}</div></>}{mode === "review" && <SpeakerButton word={word.english} onUnavailable={() => setMessage("当前设备无法播放发音，你仍然可以继续默写。")} />}</section>}
      </>}
      {message && <p className="inline-message" role="alert">{message}</p>}
      {phase === "learn" ? <button className="primary-button" type="button" onClick={beginSpelling}>{passed ? "再默写一次" : "开始默写"}</button>
        : result?.score === 100 ? <button className="primary-button" type="button" onClick={() => nextPendingIndex >= 0 ? moveTo(nextPendingIndex) : onClose()}>{nextPendingIndex >= 0 ? "下一个单词" : "返回今日计划"}</button>
          : <button className="primary-button" type="button" onClick={() => result ? beginSpelling() : checkAnswer()}>{result ? "清空再试" : "检查拼写"}</button>}
    </main>}
    {!plan.completedAt && <footer className="practice-footer"><button type="button" disabled={index === 0} onClick={() => moveTo(index - 1)}>上一个</button><div aria-hidden="true">{plan.wordIds.map((id, itemIndex) => <i className={`${itemIndex === index ? "active" : ""} ${plan.progress[id]?.passed ? "done" : ""}`} key={id} />)}</div><button type="button" disabled={index === plan.wordIds.length - 1} onClick={() => moveTo(index + 1)}>下一个</button></footer>}
  </div>;
}

function RecoveryScreen({ message, onReset }: { message: string; onReset: () => void }) {
  return <main className="recovery-shell"><section className="recovery-card"><Brand /><span className="recovery-mark" aria-hidden="true">!</span><h1>学习记录无法读取</h1><p>{message}</p><button className="primary-button" type="button" onClick={onReset}>清除损坏记录并重新开始</button><small>这个操作只会清除当前浏览器里的词芽数据。</small></section></main>;
}

export default function App() {
  const initial = useMemo(() => loadLocalState(window.localStorage), []);
  const [state, setState] = useState<LocalLearningState | null>(() => initial.state ? ensurePlanForDate(initial.state, beijingDate(), WORDS) : null);
  const [fatalError, setFatalError] = useState(initial.error);
  const [saveError, setSaveError] = useState("");
  const [tab, setTab] = useState<Tab>("today");
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [practice, setPractice] = useState<PracticeRoute | null>(null);
  const [toast, setToast] = useState("");
  const [date, setDate] = useState(beijingDate);

  function persist(next: LocalLearningState) {
    setState(next);
    setSaveError(saveLocalState(window.localStorage, next) || "");
  }

  useEffect(() => {
    if (state && !initial.error) setSaveError(saveLocalState(window.localStorage, state) || "");
  // The initial state is saved once so a generated plan survives an immediate refresh.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(""), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    function syncDate() {
      const nextDate = beijingDate();
      if (nextDate === date) return;
      setDate(nextDate);
      setPractice(null);
      setState((current) => {
        if (!current) return current;
        const next = ensurePlanForDate(current, nextDate, WORDS);
        setSaveError(saveLocalState(window.localStorage, next) || "");
        return next;
      });
    }
    window.addEventListener("focus", syncDate);
    document.addEventListener("visibilitychange", syncDate);
    return () => {
      window.removeEventListener("focus", syncDate);
      document.removeEventListener("visibilitychange", syncDate);
    };
  }, [date]);

  if (!state || fatalError) return <RecoveryScreen message={fatalError || "本机学习记录不可用。"} onReset={() => {
    if (!window.confirm("确定清除当前浏览器里的学习记录并重新开始吗？")) return;
    try { clearLocalState(window.localStorage); const next = createInitialState(); setFatalError(null); persist(next); }
    catch { setFatalError("浏览器不允许清除本地记录，请退出无痕模式后重试。"); }
  }} />;

  if (!state.settings) return <SetupScreen onSave={(settings) => {
    const result = applySettings(state, settings, date, WORDS);
    persist(result.state);
  }} />;

  const plan = state.plans[date];
  const practicePlan = practice?.mode === "review"
    ? state.reviewPlans[date]
    : practice?.mode === "extra"
      ? (state.extraPlans[date] || []).find((item) => item.id === practice.planId)
      : plan;
  return <div className="app-shell">
    <a className="skip-link" href="#main-content">跳到主要内容</a>
    <aside className="tablet-sidebar"><Brand /><nav>{NAV_ITEMS.map((item) => <button className={tab === item.id ? "active" : ""} type="button" key={item.id} onClick={() => setTab(item.id)}><span>{item.mark}</span>{item.label}</button>)}</nav><p>每天一点<br />单词发芽</p></aside>
    <main id="main-content" className="content-shell" tabIndex={-1}>
      {tab === "today" && <TodayView
        state={state}
        date={date}
        onSettings={() => setSettingsOpen(true)}
        onPractice={(mode, index = 0, planId) => setPractice({ mode, index, planId })}
        onExtra={() => {
          const result = startExtraPlan(state, date, WORDS);
          if (!result.planId) { setToast("今天已经没有可安排的加练单词了。"); return; }
          persist(result.state);
          setPractice({ mode: "extra", index: 0, planId: result.planId });
        }}
      />}
      {tab === "library" && <LibraryView settings={state.settings} onUnavailable={() => setToast("当前设备无法播放发音，你仍然可以继续学习。")} />}
      {tab === "records" && <RecordsView state={state} date={date} />}
    </main>
    <nav className="bottom-nav" aria-label="主导航">{NAV_ITEMS.map((item) => <button className={tab === item.id ? "active" : ""} type="button" key={item.id} onClick={() => setTab(item.id)}><span>{item.mark}</span>{item.label}</button>)}</nav>
    {settingsOpen && <SettingsSheet state={state} date={date} onClose={() => setSettingsOpen(false)} onSave={(settings) => {
      const result = applySettings(state, settings, date, WORDS);
      persist(result.state);
      setSettingsOpen(false);
      setToast(result.appliesToday ? "设置已保存，今日计划已更新。" : "设置已保存，将从明天的计划开始生效。");
    }} onReset={() => {
      if (!window.confirm("确定清除全部本机学习记录吗？这个操作无法撤销。")) return;
      try {
        clearLocalState(window.localStorage);
        const next = createInitialState();
        setSettingsOpen(false);
        setTab("today");
        setPractice(null);
        persist(next);
      } catch {
        setSaveError("浏览器没有允许清除本机记录，请退出无痕模式后重试。");
      }
    }} />}
    {practice && practicePlan && <PracticeScreen
      key={`${practice.mode}-${practice.planId || date}`}
      mode={practice.mode}
      plan={practicePlan}
      startIndex={practice.index}
      state={state}
      date={date}
      extraPlanId={practice.planId}
      onState={persist}
      onClose={() => setPractice(null)}
    />}
    {saveError && <div className="save-warning" role="alert">{saveError}</div>}
    {toast && <div className="toast" role="status" aria-live="polite">{toast}</div>}
  </div>;
}
