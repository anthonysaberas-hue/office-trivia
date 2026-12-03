/* Office Trivia: projector window. Renders whatever state the host window sends. */
(function () {
  'use strict';
  const V = window.TriviaView;
  const stage = document.getElementById('stage');
  let state = null;

  function render() {
    stage.innerHTML = state ? V.renderStage(state) : V.renderTitle();
    V.updateTimers(document, state, Date.now());
  }

  window.addEventListener('message', (e) => {
    if (e.data && e.data.type === 'state') { state = e.data.state; render(); }
  });
  setInterval(() => V.updateTimers(document, state, Date.now()), 200);

  document.addEventListener('dblclick', () => {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen().catch(() => {});
    else document.exitFullscreen();
  });

  render();
  if (window.opener) window.opener.postMessage({ type: 'display-ready' }, '*');
})();
