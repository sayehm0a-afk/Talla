/* طلّة — iPhone app only: the demo guest page opens inside the app, so it gets a way back to the studio. */
(function () {
  "use strict";
  var Cap = window.Capacitor;
  if (!(Cap && Cap.isNativePlatform && Cap.isNativePlatform())) return;
  var ar = (document.documentElement.lang || "ar") === "ar" && (localStorage.getItem("talla:lang") || "ar") === "ar";
  var b = document.createElement("button");
  b.type = "button";
  b.className = "native-back";
  b.setAttribute("aria-label", ar ? "رجوع للاستوديو" : "Back to the studio");
  b.textContent = ar ? "رجوع للاستوديو" : "Back to the studio";
  b.onclick = function () { location.href = "index.html#/"; };
  document.body.appendChild(b);
})();
