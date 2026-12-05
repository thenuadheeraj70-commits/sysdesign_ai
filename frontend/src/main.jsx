import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App.jsx";
import "./styles/product.css";

const product = document.getElementById("product") ?? document.getElementById("root");
const landing = document.querySelector(".landing-view");
const root = ReactDOM.createRoot(product);
let mounted = false;

function renderRoute() {
  const route = window.location.hash;
  const shared = new URLSearchParams(window.location.search).has("shared");
  const showProduct = !landing || shared || route === "#/app" || route === "#/signin";
  if (landing) landing.hidden = showProduct;
  product.hidden = !showProduct;
  if (!showProduct || mounted) return;
  mounted = true;
  root.render(
    <React.StrictMode>
      <App
        onLogin={() => window.history.replaceState(null, "", "#/app")}
        onLogout={() => window.history.replaceState(null, "", "#/signin")}
      />
    </React.StrictMode>
  );
}

window.addEventListener("hashchange", () => {
  if (window.location.hash.startsWith("#/")) window.scrollTo(0, 0);
  renderRoute();
});

const glow = document.querySelector(".pointer-glow");
if (glow && matchMedia("(pointer: fine) and (prefers-reduced-motion: no-preference)").matches) {
  window.addEventListener(
    "pointermove",
    (event) => {
      glow.style.left = `${event.clientX}px`;
      glow.style.top = `${event.clientY}px`;
    },
    { passive: true }
  );
}

renderRoute();
