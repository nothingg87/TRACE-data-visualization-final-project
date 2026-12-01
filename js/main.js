const status = document.querySelector("#status");

status.textContent = window.d3
  ? `D3 ${window.d3.version} 已載入`
  : "D3 載入失敗，請檢查 lib/d3.v7.min.js";