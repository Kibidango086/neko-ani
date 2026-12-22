// ==UserScript==
// @name         Neko-Ani Video Helper
// @namespace    https://github.com/neko-stream/neko-ani
// @version      3.0
// @description  Neko-Ani CORS 桥接：抓取片源页面与视频流
// @author       Neko-Ani
// @match        *://neko-ani.kibidango.top/*
// @match        *://neko-ani.vercel.app/*
// @match        *://localhost/*
// @match        *://127.0.0.1/*
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @run-at       document-start
// @connect      *
// ==/UserScript==

"use strict";
(() => {
  // src/shared/version.ts
  var USERSCRIPT_VERSION = "3.0";

  // src/userscript/main.ts
  var VERSION = USERSCRIPT_VERSION;
  var MIN_TIMEOUT = 5e3;
  var MAX_TIMEOUT = 12e4;
  function buildHeaders(url, options) {
    const headers = { ...options.headers ?? {} };
    if (headers["X-Neko-Referer"]) {
      headers.Referer = headers["X-Neko-Referer"];
      delete headers["X-Neko-Referer"];
    }
    if (!headers.Referer) {
      try {
        headers.Referer = new URL(url).origin + "/";
      } catch {
      }
    }
    return headers;
  }
  function bridgeFetch(url, options = {}) {
    return new Promise((resolve, reject) => {
      if (!/^https?:\/\//i.test(url)) {
        reject(new Error("仅支持 http(s) 地址"));
        return;
      }
      const responseType = options.responseType === "arraybuffer" ? "arraybuffer" : "text";
      const timeout = Math.min(MAX_TIMEOUT, Math.max(MIN_TIMEOUT, options.timeout ?? 3e4));
      GM_xmlhttpRequest({
        method: options.method ?? "GET",
        url,
        headers: buildHeaders(url, options),
        data: options.body,
        responseType,
        timeout,
        onload: (response) => {
          let data;
          if (responseType === "arraybuffer") {
            data = response.response instanceof ArrayBuffer ? response.response : new ArrayBuffer(0);
          } else {
            data = typeof response.response === "string" ? response.response : response.responseText ?? "";
          }
          resolve({
            status: response.status,
            data,
            headers: response.responseHeaders ?? "",
            finalUrl: response.finalUrl || url
          });
        },
        onerror: () => reject(new Error("网络请求失败")),
        ontimeout: () => reject(new Error("请求超时")),
        onabort: () => reject(new Error("请求已取消"))
      });
    });
  }
  var bridge = {
    version: VERSION,
    fetch: bridgeFetch
  };
  function exposeBridge() {
    const target = typeof unsafeWindow !== "undefined" ? unsafeWindow : window;
    target.NEKO_ANI_BRIDGE = bridge;
    target.NEKO_ANI_BRIDGE_VERSION = VERSION;
    try {
      window.NEKO_ANI_BRIDGE = bridge;
    } catch {
    }
    try {
      target.dispatchEvent(
        new CustomEvent("neko-ani-bridge-ready", { detail: { version: VERSION } })
      );
    } catch {
    }
    console.log(`%c🐾 [Neko-Helper] Bridge v${VERSION} ready`, "color:#d0bcff;font-weight:bold;");
  }
  exposeBridge();
})();
