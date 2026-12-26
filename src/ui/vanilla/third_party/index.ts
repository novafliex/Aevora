import "./reset.css";

const { js, css, html } = window.__SLU_WIDGET;

if (html) {
  document.body.innerHTML = html;
}

if (css) {
  const style = document.createElement("style");
  style.textContent = css;
  document.head.appendChild(style);
}

if (js) {
  const script = document.createElement("script");
  script.type = "module";
  // Use an explicit module URL without enabling inline scripts throughout the app.
  const url = URL.createObjectURL(new Blob([js], { type: "text/javascript" }));
  script.src = url;
  script.onload = script.onerror = () => URL.revokeObjectURL(url);
  document.head.appendChild(script);
}
