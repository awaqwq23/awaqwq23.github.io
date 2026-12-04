(() => {
  'use strict';
  const na = 'https://main-bakafire.ssl-lolipop.jp/furuyoni/na/dl/furuyoni_comprehensive_rule.pdf';
  const re = 'https://furuyoni.sekiseiro.com/re/rules/comprehensive-rule/append/';
  const author = 'BakaFire Party / Sekiseiro（原文）；本站直译';
  function entry(title, text, edition, section, page) {
    return {
      title, text, author,
      url: edition === 're' ? re + '#append-sec-' + section : na + '#page=' + page,
      edition: edition === 're' ? '再演官方综合规则 · 日文直译' : '新幕官方综合规则 · 2025-06-02修订 · 日文直译'
    };
  }
  function get(owner, card, season) {
    if (!owner) return [];
    const lineage = card?.lineage || card?.id?.replace(/^(?:na|re)_/, '').replace(/_s\d+(?:_\d+)?$/, '') || '';
    const current = typeof season === 'string' ? window.FURUYONI?.seasons?.find(s => s.id === season) : season;
    const currentEdition = (typeof season === 'string' ? season : season?.id || '').startsWith('re-') ? 're' : 'na';
    const currentCard = !card || current?.forms?.some(f => f.cards.some(c => c.id === card.id));
    const edition = currentCard ? currentEdition : card?.id?.startsWith('re_') ? 're' : card?.id?.startsWith('na_') ? 'na' : currentEdition;
    if (owner.id === '12_raira_a1' && (!card || card.text?.includes('岚之力'))) {
      return [entry('岚之力（§10-'+(edition==='re'?'4':'5')+'）',
        '选择风神槽或雷神槽，降低所选槽1至3点，执行对应效果。风神1：距↔虚（1）；2：抽一张牌，再盖伏一张手牌；3：自己获得一点集中力，对方失去一点集中力。雷神1：本回合下次攻击+1/+0；2：进行距离0–4、伤害1/1的攻击；3：本回合下次对装伤害不为“－”的攻击+0/+1。',
        edition, 10, 50)];
    }
    if (owner.id === '19_megumi_a1' && edition === 're' && (!card || card.text?.includes('虚拟树'))) {
      return [entry('虚拟树的种子移动（§17-9-2、§17-9-3）',
        '付与上的种子返回土壤时，可按返回数量在虚拟树上播种；因破绽处理返回时不触发。自己的主要阶段开始时，将树上最低位置的一枚种子以未萌芽状态移回土壤。',
        edition, 17, 57)];
    }
    if (owner.id === '10_kururu_a1' && (!card || /^10_kururu_a1_s_3(?:_ex1)?$/.test(lineage))) {
      return [entry('世纪的大发现（§8-4）',
        '查看对方的王牌。选择一名玩家，将游戏外属于该玩家、且在眼前构筑中未被选择的全部王牌，以未使用状态移至自己的王牌区；这些牌的所有者变为自己。从自己的追加牌获得未使用的「壮绝旅程」，然后移除产生此效果的牌。以此移除的牌在本回合内无法使用。',
        edition, 8, 45)];
    }
    if (owner.id === '13_utsuro_a1' && (!card || /^13_utsuro_a1_s_1(?:_ex[1-4])?$/.test(lineage))) {
      const gain = edition === 're' ? '，并以已使用状态获得追加牌Ex1「夙愿」' : '';
      return [entry('终焉之影复苏（§11-2）',
        '移除自己牌库、弃牌、盖牌、付与区及手牌中的全部非王牌；付与的破弃效果不结算。所移除卡牌上的樱花结晶全部送至虚。将追加牌Ex2、Ex3、Ex4加入自己的弃牌' + gain + '，然后重组牌库。',
        edition, 11, 51)];
    }
    if (owner.id === '16_yatsuha_aa1' && (!card || /^16_yatsuha_aa1_n_7(?:_ex[12])?$/.test(lineage))) {
      return [
        entry('散樱代的旅途：出发与移动（§14-5、§14-6）',
          '选择回忆中的一个位置作为起点，从虚移一枚樱花结晶到该位置。已经出发过的玩家再次结算出发效果时，改为不执行任何事。顺时针移动时，结晶移至数值大一的位置；所在地为4时移至1。',
          edition, 14, 54),
        entry('回忆中的位置效果（§14-4）',
          '1：获得一点集中力。2：选择双方任意一张付与，将一枚樱花结晶从该付与移至虚，或从虚移至该付与。3：从自己的弃牌或盖牌选一张牌，置于自己的牌库底。4：抽一张牌。',
          edition, 14, 54),
        entry('归途（§14-7）',
          '从手牌选择至多一张牌，将自己牌库、弃牌、盖牌、付与区及手牌中，除所选牌之外的全部自己所有的通常牌移至回忆；付与的破弃效果不结算。回忆中的结晶全部送至虚，从追加牌获得未使用的「她眼中的散樱代」。',
          edition, 14, 54)
      ];
    }
    return [];
  }
  window.FuruyoniRuleTexts = Object.freeze({get});
})();
