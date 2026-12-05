// Public community Wiki builds; only complete recipes are included.
window.FuruyoniMorePairs = [
  {
    "id": "jp-book-pole-proof",
    "label": "书／棹 · 森罗判证",
    "author": "ふるよに攻略Wiki 编辑者",
    "sourceSeason": "再演（原文未细分小版本；按本站 S1-2 牌池适配）",
    "version": "res1-2",
    "forms": [
      "07_shinra_o",
      "19_megumi_o"
    ],
    "formNames": [
      "森罗（书）",
      "希（棹）"
    ],
    "cards": [
      {
        "formId": "07_shinra_o",
        "kind": "normal",
        "slot": "n_1",
        "name": "立论",
        "verified": true
      },
      {
        "formId": "07_shinra_o",
        "kind": "normal",
        "slot": "n_2",
        "name": "反论",
        "verified": true
      },
      {
        "formId": "07_shinra_o",
        "kind": "normal",
        "slot": "n_3",
        "name": "诡辩",
        "verified": true
      },
      {
        "formId": "07_shinra_o",
        "kind": "normal",
        "slot": "n_6",
        "name": "壮语",
        "verified": true
      },
      {
        "formId": "07_shinra_o",
        "kind": "normal",
        "slot": "n_7",
        "name": "论破",
        "verified": true
      },
      {
        "formId": "19_megumi_o",
        "kind": "normal",
        "slot": "n_5",
        "name": "苇草",
        "verified": true
      },
      {
        "formId": "19_megumi_o",
        "kind": "normal",
        "slot": "n_6",
        "name": "凤仙花",
        "verified": true
      },
      {
        "formId": "07_shinra_o",
        "kind": "special",
        "slot": "s_2",
        "name": "诸事理解",
        "verified": true
      },
      {
        "formId": "07_shinra_o",
        "kind": "special",
        "slot": "s_4",
        "name": "森罗判证",
        "verified": true
      },
      {
        "formId": "19_megumi_o",
        "kind": "special",
        "slot": "s_2",
        "name": "可能性之枝",
        "verified": true
      }
    ],
    "sourceUrl": "https://wikiwiki.jp/furuyoni/シンラ／メグミ",
    "authorExcerpt": "起手找诡辩，首回合两次前进，第二回合进攻。再用诡辩削命、储气，重铸后保留壮语。检查对手命与剩余付与牌数量后展开森罗判证，用基本动作守住剩余回合。"
  },
  {
    "id": "jp-fan-rider-clock",
    "label": "扇／骑 · 抢先取命守住命差",
    "author": "ふるよに攻略Wiki 编辑者",
    "sourceSeason": "再演（原文未细分小版本；按本站 S1-2 牌池适配）",
    "version": "res1-2",
    "forms": [
      "04_tokoyo_o",
      "11_thallya_o"
    ],
    "formNames": [
      "常世（扇）",
      "萨莉亚（骑）"
    ],
    "cards": [
      {
        "formId": "04_tokoyo_o",
        "kind": "normal",
        "slot": "n_1",
        "name": "梳流",
        "verified": true
      },
      {
        "formId": "04_tokoyo_o",
        "kind": "normal",
        "slot": "n_2",
        "name": "脱兔",
        "verified": true
      },
      {
        "formId": "04_tokoyo_o",
        "kind": "normal",
        "slot": "n_3",
        "name": "雅击",
        "verified": true
      },
      {
        "formId": "04_tokoyo_o",
        "kind": "normal",
        "slot": "n_7",
        "name": "晴舞台",
        "verified": true
      },
      {
        "formId": "11_thallya_o",
        "kind": "normal",
        "slot": "n_1",
        "name": "Burning Steam",
        "verified": true
      },
      {
        "formId": "11_thallya_o",
        "kind": "normal",
        "slot": "n_2",
        "name": "Waving Edge",
        "verified": true
      },
      {
        "formId": "11_thallya_o",
        "kind": "normal",
        "slot": "n_3",
        "name": "Shield Charge",
        "verified": true
      },
      {
        "formId": "04_tokoyo_o",
        "kind": "special",
        "slot": "s_1",
        "name": "久远之花",
        "verified": true
      },
      {
        "formId": "04_tokoyo_o",
        "kind": "special",
        "slot": "s_2",
        "name": "千岁之鸟",
        "verified": true
      },
      {
        "formId": "11_thallya_o",
        "kind": "special",
        "slot": "s_2",
        "name": "Omega-Burst",
        "verified": true
      }
    ],
    "sourceUrl": "https://wikiwiki.jp/furuyoni/トコヨ／サリヤ",
    "authorExcerpt": "调度寻找Burning Steam与晴舞台，第二或第三回合衔接。梳流可调到底部，争取首巡削两命。中盘攒四张手牌再组合进攻；用打消守住命差。原文未写终盘步骤。"
  }
];

Object.assign(window.FuruyoniDeckRoles, {
  "jp-book-pole-proof": {
    "立论": "盖掉对方牌库，兼顾消耗与干扰关键牌；对方牌库不足两张时改削装，可制造虚。",
    "反论": "打消通常攻击，保护展开付与后的防线；原文特别提醒梳流和镜像诡辩等例外。",
    "诡辩": "前期主要伤害，也消耗对方牌库，为森罗判证压低命线。",
    "壮语": "神算时反复使用，成为判证主力；回顶还能调牌库数量、间接保留更多关键牌。",
    "论破": "原文重视它触发判证取命；纳较高，应尽早展开以赶上判证的有效期。",
    "苇草": "放种晶威慑爪或等待明灭如灯的伞，同时给判证提供伤害；需要引用时可换此格。",
    "凤仙花": "畏缩可灵活安排，也为判证供弹；对方疏于补装时，破弃的2/1可能额外取命。",
    "诸事理解": "判证展开后补一命伤害；鬼谋效果平时较少使用，关键时仍可考虑。",
    "森罗判证": "核心收尾与回复手段，原文估计展开期间可取五至六命，须先数付与牌是否够。",
    "可能性之枝": "弥补书对大型王牌的防守；该对局用不上时，可换完全论破或天地反驳。"
  },
  "jp-fan-rider-clock": {
    "梳流": "稳定取一命，回顶效果还能整理下一轮抽牌。",
    "脱兔": "让梳流、晴舞台更容易出手，提高整套距离运作的稳定性。",
    "雅击": "展开晴舞台后重点保留打消用途；达到打消条件时可积极使用。",
    "晴舞台": "兼顾资源与持续取命；骑的攻击选择骑动前进，帮助保证下一回合的距离。",
    "Burning Steam": "首巡接晴舞台很强；对方装接可造虚，若命接导致缺虚，则把晴舞台盖作动作。",
    "Waving Edge": "承担接近与启动，主要给Shield Charge铺路。",
    "Shield Charge": "先准备梳流或晴舞台再进攻，避免只用它与Waving Edge组成单薄连段。",
    "久远之花": "既能打消又能取命，终盘可用来守住胜势。",
    "千岁之鸟": "原文推荐第二巡末使用；对方王牌威胁大时，应先留气给防守王牌。",
    "Omega-Burst": "另一张打消王牌，还恢复燃料，因此通常优先于久远之花使用。"
  }
});
