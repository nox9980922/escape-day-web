// ui.js 的 append()：畫面上每一個 el(...) 的子元素都經過它。
// 原生的 node.append() 會把 null 印成「null」、把陣列印成「[object HTMLParagraphElement],…」，
// 不會報錯，只會在畫面上多出那幾個字，所以這裡用一個假的節點把規則釘住。
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { append } from '../js/ui.js';

// 行為照瀏覽器的 ParentNode.append：節點照放，其他東西一律變成字串。
class FakeNode {
  constructor(text = '') {
    this.children = text ? [text] : [];
  }

  append(...items) {
    for (const item of items) this.children.push(item instanceof FakeNode ? item : String(item));
  }

  get textContent() {
    return this.children.map((c) => (typeof c === 'string' ? c : c.textContent)).join('');
  }
}

function withFakeNode(fn) {
  const saved = globalThis.Node;
  globalThis.Node = FakeNode;
  try {
    fn();
  } finally {
    globalThis.Node = saved;
  }
}

test('append() 攤平多層陣列，略過 null／undefined／false／空字串', () => {
  withFakeNode(() => {
    const box = new FakeNode();
    // [標題, list.map(...)] 這種寫法：第二層的陣列也要攤平。
    append(box, [new FakeNode('標題'), null, [undefined, false, [new FakeNode('項目'), '']], '字']);
    assert.equal(box.textContent, '標題項目字');
    assert.equal(box.children.length, 3);
  });
});

test('append() 照印數字，0 也是內容', () => {
  withFakeNode(() => {
    const box = new FakeNode();
    append(box, [0, ' 場']);
    assert.equal(box.textContent, '0 場');
  });
});

test('append() 只給一個子元素（不是陣列）或什麼都不給也可以', () => {
  withFakeNode(() => {
    const box = new FakeNode();
    append(box, '一段字');
    append(box, null);
    append(box, undefined);
    append(box, new FakeNode('節點'));
    assert.equal(box.textContent, '一段字節點');
  });
});
