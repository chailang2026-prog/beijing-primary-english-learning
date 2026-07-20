import type { Term, WordCategory, WordLexeme } from "./types";

type SeedWord = readonly [english: string, chinese: string, category: WordCategory, ...tags: string[]];

const CATALOG_SOURCE = "https://www.moe.gov.cn/ewebeditor/uploadfile/2014/06/03/20140603103216574.pdf";
const PUBLIC_INDEX_SOURCE = "https://haoke100.com/ke/40176.html";
const GEILIEN_3B_SOURCE = "https://2.geilien.cn/ebooks/beijing/3b/wenben/unit1.html";
const KOOLEARN_1A_SOURCE = "https://www.koolearn.com/dict/tag_1848_1.html";

const volumes: Array<{ grade: number; term: Term; sources: string[]; words: SeedWord[] }> = [
  { grade: 1, term: "上", sources: [CATALOG_SOURCE, KOOLEARN_1A_SOURCE], words: [
    ["hello", "你好", "日常表达"], ["name", "名字", "人物家庭"], ["boy", "男孩", "人物家庭"],
    ["girl", "女孩", "人物家庭"], ["book", "书", "学校用品"], ["pen", "钢笔", "学校用品"],
    ["school", "学校", "地点建筑"], ["teacher", "老师", "人物家庭"], ["mum", "妈妈", "人物家庭"],
    ["dad", "爸爸", "人物家庭"], ["one", "一", "数字时间"], ["two", "二", "数字时间"],
  ]},
  { grade: 1, term: "下", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["spring", "春天", "天气自然", "季节"], ["bird", "鸟", "动物植物"], ["flower", "花", "动物植物"],
    ["cat", "猫", "动物植物"], ["dog", "狗", "动物植物"], ["apple", "苹果", "食物饮料"],
    ["milk", "牛奶", "食物饮料"], ["red", "红色", "衣物颜色"], ["blue", "蓝色", "衣物颜色"],
    ["run", "跑", "动作"], ["jump", "跳", "动作"], ["sing", "唱歌", "动作"],
  ]},
  { grade: 2, term: "上", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["morning", "早晨", "数字时间"], ["afternoon", "下午", "数字时间"], ["friend", "朋友", "人物家庭"],
    ["family", "家庭", "人物家庭"], ["classroom", "教室", "地点建筑"], ["desk", "书桌", "家具家居"],
    ["chair", "椅子", "家具家居"], ["bus", "公共汽车", "交通工具"], ["bike", "自行车", "交通工具"],
    ["autumn", "秋天", "天气自然", "季节"], ["sunny", "晴朗的", "天气自然"], ["play", "玩", "动作"],
  ]},
  { grade: 2, term: "下", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["winter", "冬天", "天气自然", "季节"], ["snow", "雪", "天气自然"], ["coat", "外套", "衣物颜色"],
    ["trousers", "裤子", "衣物颜色"], ["rice", "米饭", "食物饮料"], ["noodles", "面条", "食物饮料"],
    ["doctor", "医生", "人物家庭"], ["hospital", "医院", "地点建筑"], ["train", "火车", "交通工具"],
    ["plane", "飞机", "交通工具"], ["swim", "游泳", "运动爱好"], ["dance", "跳舞", "运动爱好"],
  ]},
  { grade: 3, term: "上", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["September", "九月", "数字时间"], ["class", "班级；课", "学校用品"], ["subject", "学科", "学校用品"],
    ["English", "英语", "学校用品"], ["maths", "数学", "学校用品"], ["computer", "电脑", "学校用品"],
    ["library", "图书馆", "地点建筑"], ["breakfast", "早餐", "食物饮料"], ["lunch", "午餐", "食物饮料"],
    ["football", "足球", "运动爱好"], ["weather", "天气", "天气自然"], ["cloudy", "多云的", "天气自然"],
  ]},
  { grade: 3, term: "下", sources: [CATALOG_SOURCE, GEILIEN_3B_SOURCE], words: [
    ["tomorrow", "明天", "数字时间"], ["woman", "女人", "人物家庭"], ["plant", "植物；种植", "动物植物"],
    ["fun", "乐趣", "描述词"], ["people", "人们", "人物家庭"], ["favourite", "最喜欢的", "描述词"],
    ["turn", "转动；轮次", "动作"], ["bird", "鸟", "动物植物"], ["hear", "听见", "动作"],
    ["out", "在外面", "描述词"], ["season", "季节", "天气自然"], ["warm", "温暖的", "天气自然"],
  ]},
  { grade: 4, term: "上", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["live", "居住", "动作"], ["air", "空气", "天气自然"], ["lake", "湖", "天气自然"],
    ["farmer", "农民", "人物家庭"], ["interesting", "有趣的", "描述词"], ["clever", "聪明的", "描述词"],
    ["hamburger", "汉堡包", "食物饮料"], ["soup", "汤", "食物饮料"], ["healthy", "健康的", "身体健康"],
    ["buy", "买", "动作"], ["borrow", "借", "动作"], ["robot", "机器人", "其他"],
  ]},
  { grade: 4, term: "下", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["museum", "博物馆", "地点建筑"], ["hospital", "医院", "地点建筑"], ["station", "车站", "地点建筑"],
    ["vase", "花瓶", "家具家居"], ["thick", "厚的", "描述词"], ["sound", "声音", "其他"],
    ["travel", "旅行", "运动爱好"], ["tomato", "西红柿", "食物饮料"], ["supermarket", "超市", "地点建筑"],
    ["comfortable", "舒适的", "描述词"], ["spring", "春天", "天气自然"], ["garden", "花园", "地点建筑"],
  ]},
  { grade: 5, term: "上", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["dinner", "晚餐", "食物饮料"], ["busy", "忙碌的", "描述词"], ["early", "早的", "描述词"],
    ["driver", "司机", "人物家庭"], ["brave", "勇敢的", "描述词"], ["cousin", "堂（表）兄弟姐妹", "人物家庭"],
    ["winter", "冬天", "天气自然"], ["ski", "滑雪", "运动爱好"], ["team", "队伍", "运动爱好"],
    ["baseball", "棒球", "运动爱好"], ["Canada", "加拿大", "地点建筑"], ["river", "河流", "天气自然"],
  ]},
  { grade: 5, term: "下", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["holiday", "假期", "节日文化"], ["plane", "飞机", "交通工具"], ["camera", "照相机", "其他"],
    ["beach", "海滩", "天气自然"], ["famous", "著名的", "描述词"], ["excited", "兴奋的", "描述词"],
    ["airport", "机场", "地点建筑"], ["subway", "地铁", "交通工具"], ["hotel", "旅馆", "地点建筑"],
    ["email", "电子邮件", "日常表达"], ["museum", "博物馆", "地点建筑"], ["garden", "花园", "地点建筑"],
  ]},
  { grade: 6, term: "上", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["young", "年轻的", "描述词"], ["world", "世界", "地点建筑"], ["worker", "工人", "人物家庭"],
    ["west", "西方；西部", "地点建筑"], ["visitor", "参观者", "人物家庭"], ["twelve", "十二", "数字时间"],
    ["tiger", "老虎", "动物植物"], ["tie", "领带", "衣物颜色"], ["Thursday", "星期四", "数字时间"],
    ["those", "那些", "日常表达"], ["history", "历史", "学校用品"], ["country", "国家", "地点建筑"],
  ]},
  { grade: 6, term: "下", sources: [CATALOG_SOURCE, PUBLIC_INDEX_SOURCE], words: [
    ["worry", "担心", "动作"], ["problem", "问题", "其他"], ["scientist", "科学家", "人物家庭"],
    ["astronaut", "宇航员", "人物家庭"], ["future", "未来", "数字时间"], ["Earth", "地球", "天气自然"],
    ["protect", "保护", "动作"], ["pollution", "污染", "天气自然"], ["invention", "发明", "其他"],
    ["culture", "文化", "节日文化"], ["journey", "旅行", "运动爱好"], ["graduate", "毕业", "动作"],
  ]},
];

export const WORDS: WordLexeme[] = volumes.flatMap((volume) =>
  volume.words.map(([english, chinese, primaryCategory, ...tags], index) => ({
    id: `bj11-g${volume.grade}${volume.term === "上" ? "a" : "b"}-${String(index + 1).padStart(3, "0")}`,
    english,
    chinese,
    grade: volume.grade,
    term: volume.term,
    unit: Math.floor(index / 3) + 1,
    lessonOrder: index + 1,
    primaryCategory,
    tags,
    textbookVersion: "北京2011版·一年级起点",
    publicSources: volume.sources,
    reviewStatus: "pending" as const,
  })),
);

export const WORDS_BY_ID = new Map(WORDS.map((word) => [word.id, word]));

export function wordsForVolume(grade: number, term: Term) {
  return WORDS.filter((word) => word.grade === grade && word.term === term)
    .sort((left, right) => left.unit - right.unit || left.lessonOrder - right.lessonOrder);
}
