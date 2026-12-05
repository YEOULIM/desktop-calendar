// ==UserScript==
// @name         여늘 리뷰 분석 (자동 실행)
// @namespace    https://yeoulim.github.io/
// @version      1.0
// @description  에이블리 상품·리뷰 페이지에서 여늘 리뷰 분석을 자동으로 불러와요. 분석한 상품은 페이지를 다시 열어도 패널이 바로 떠요.
// @match        https://mobile.a-bly.com/*
// @match        https://m.a-bly.com/*
// @run-at       document-idle
// @grant        none
// @noframes
// @downloadURL  https://yeoulim.github.io/desktop-calendar/tools/ably-review.user.js
// @updateURL    https://yeoulim.github.io/desktop-calendar/tools/ably-review.user.js
// ==/UserScript==
(function () {
  'use strict';
  // 실제 기능은 북마크와 같은 코드(ably-review.js)를 매번 최신으로 불러와서 씀
  const de = document.documentElement;
  de.dataset.ylrUs = '1';   // 자동 실행 확장이 있다는 표시
  de.dataset.ylrAuto = '1'; // 이번 로드는 페이지가 열릴 때 자동으로 부른 것
  const s = document.createElement('script');
  s.src = 'https://yeoulim.github.io/desktop-calendar/tools/ably-review.js?t=' + Date.now();
  (document.body || de).appendChild(s);
})();
