// 内置浏览器反向代理（Cloudflare Worker，免费档）
// 用途：把目标站套进 workers.dev 同源路径，改写 Set-Cookie 为 SameSite=None，
//       使第三方站点能在首页内嵌 iframe 里正常登录（绕开 Lax cookie 跨站不发送的限制）。
// 部署：Cloudflare dashboard → Workers → 创建 Worker → 粘贴本文件全部内容 → Deploy。
// 访问形式：https://<worker名>.<账号子域>.workers.dev/080a806d771b5621c870f24bcde52d84/https://目标站/路径
// 路径前缀 token 防止他人盗用本 Worker 流量；首页壳里会烘焙同一 token。

const TOKEN = '080a806d771b5621c870f24bcde52d84';
const PREFIX = '/' + TOKEN + '/';

export default {
  async fetch(req) {
    const url = new URL(req.url);
    let target;
    if (url.pathname.startsWith(PREFIX)) {
      const raw = url.pathname.slice(PREFIX.length) + url.search;
      if (!/^https?:\/\//i.test(raw)) return new Response('bad target', { status: 400 });
      try { target = new URL(raw); } catch { return new Response('bad target', { status: 400 }); }
    } else {
      // 根绝对路径（/assets/、/tools/_ajax/、整页跳 /home）解析会丢前缀：Referer 或 pxTarget cookie 回溯源站
      const ref = req.headers.get('referer') || '';
      let base = null;
      try {
        const r = new URL(ref);
        if (r.origin === url.origin && r.pathname.startsWith(PREFIX)) base = new URL(r.pathname.slice(PREFIX.length));
      } catch {}
      if (!base) {
        const ck = (req.headers.get('cookie') || '').match(/(?:^|;\s*)pxTarget=([^;]+)/);
        if (ck) { try { const o = new URL(decodeURIComponent(ck[1])); if (/^https?:$/.test(o.protocol)) base = o; } catch {} }
      }
      if (!base) return new Response('forbidden', { status: 403 });
      try { target = new URL(url.pathname + url.search, base.origin); } catch { return new Response('bad target', { status: 400 }); }
    }
    const h = target.hostname.toLowerCase();
    // 防 SSRF：拒绝本机/内网地址
    if (h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal') ||
        /^(127\.|10\.|0\.|169\.254\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(h) ||
        h === '[::1]' || h.startsWith('[fc') || h.startsWith('[fd')) {
      return new Response('bad target', { status: 400 });
    }

    // 只转发必要请求头；Origin/Referer 伪装成目标站自身，降低 WAF 拦截概率
    const headers = new Headers();
    for (const k of ['user-agent', 'accept', 'accept-language', 'cookie', 'content-type', 'x-requested-with']) {
      const v = req.headers.get(k);
      if (v) headers.set(k, v);
    }
    headers.set('origin', target.origin);
    headers.set('referer', target.origin + '/');

    const hasBody = !['GET', 'HEAD'].includes(req.method);
    // 源站 openresty 偶发 500/520：GET/HEAD 与只读配置接口重试两次；涉钱 POST 绝不重试防重复提交
    const retryable = !hasBody || /\/tools\/_ajax\/(frontSkinSetting|cache\/)/i.test(target.pathname);
    const body = hasBody ? (retryable ? await req.arrayBuffer() : req.body) : undefined;
    let resp;
    for (let attempt = 0; ; attempt++) {
      try {
        resp = await fetch(target.toString(), {
          method: req.method,
          headers,
          body,
          redirect: 'manual',
        });
      } catch (e) {
        if (retryable && attempt < 2) { await new Promise(r => setTimeout(r, 300)); continue; }
        return new Response('proxy fetch failed: ' + e.message, { status: 502 });
      }
      if (resp.status >= 500 && retryable && attempt < 2) { await new Promise(r => setTimeout(r, 300)); continue; }
      break;
    }

    const out = new Headers(resp.headers);
    out.delete('x-frame-options');
    out.delete('content-security-policy');
    out.delete('content-security-policy-report-only');
    out.delete('content-encoding');
    out.delete('content-length');
    out.delete('strict-transport-security');

    // cookie 改写：去 Domain（否则浏览器拒收）、去原 SameSite，补 Secure + SameSite=None
    const cookies = typeof out.getSetCookie === 'function' ? resp.headers.getSetCookie() : [];
    out.delete('set-cookie');
    for (const c of cookies) {
      let v = c.replace(/;\s*Domain=[^;]*/gi, '').replace(/;\s*SameSite=[^;]*/gi, '');
      if (!/;\s*Secure\b/i.test(v)) v += '; Secure';
      v += '; SameSite=None';
      out.append('set-cookie', v);
    }

    // 重定向指回代理路径
    if ([301, 302, 303, 307, 308].includes(resp.status)) {
      const loc = resp.headers.get('location');
      if (loc) {
        try { out.set('location', PREFIX + new URL(loc, target).toString()); } catch {}
      }
      return new Response(null, { status: resp.status, headers: out });
    }
    if (resp.status === 204 || resp.status === 304 || req.method === 'HEAD') {
      return new Response(null, { status: resp.status, headers: out });
    }

    const ct = resp.headers.get('content-type') || '';
    if (/text\/html/i.test(ct)) {
      // 禁启发式缓存（否则浏览器拿旧 index 跑旧注入脚本）；记住源站供根路径请求回溯
      out.set('cache-control', 'no-store');
      out.append('set-cookie', 'pxTarget=' + encodeURIComponent(target.origin) + '; Path=/; Secure; SameSite=None');
      let html = await resp.text();
      // 站内新标签一律改当前页
      html = html.replace(/target\s*=\s*(['"])_blank\1/gi, 'target=$1_self$1');
      // 绝对/协议相对链接改走代理，保持整站浏览不跳出
      html = html.replace(/(href|src|action)\s*=\s*(['"])(https?:\/\/[^'"]+)\2/gi,
        (s, a, q, u) => a + '=' + q + PREFIX + u + q);
      html = html.replace(/(href|src|action)\s*=\s*(['"])\/\/([^'"]+)\2/gi,
        (s, a, q, u) => a + '=' + q + PREFIX + 'https://' + u + q);
      // 根绝对路径补前缀（SPA 的 /assets/、/static/ 等），已带前缀的跳过
      html = html.replace(/(href|src|action)\s*=\s*(['"])\/(?!\/)([^'"]*)\2/gi,
        (s, a, q, p) => p.startsWith(TOKEN + '/') ? s : a + '=' + q + PREFIX + target.origin + '/' + p + q);
      // meta refresh 跳转
      html = html.replace(/(<meta[^>]*http-equiv\s*=\s*['"]?refresh['"]?[^>]*content\s*=\s*['"][^'"]*url=)([^'">]+)/gi,
        (s, p, u) => { try { return p + PREFIX + new URL(u.trim(), target).toString(); } catch { return s; } });
      // 运行时 JS 拼出来的链接（选线页 autourl innerHTML）静态改写不到：点击瞬间拦截改代理路径；
      // Vue router 会 pushState 根路径丢前缀：包 history 方法补前缀，保 Referer 回溯链不断
      const inject = '<script>(function(){var T="' + TOKEN + '";var P=location.origin+"/"+T+"/";' +
        'var O=(location.pathname.match(/^\\/[0-9a-f]{32}\\/https?:\\/\\/[^/]+/)||[""])[0];' +
        'function fix(h){if(/^https?:\\/\\//i.test(h)&&h.indexOf("/"+T+"/")<0)return P+h;' +
        'if(/^\\/\\//.test(h))return P+"https:"+h;' +
        'if(O&&h.charAt(0)==="/"&&h.indexOf("/"+T+"/")!==0)return O+h;return h;}' +
        'document.addEventListener("click",function(e){var t=e.target,a=t&&t.closest?t.closest("a"):null;' +
        'if(!a)return;var h=a.getAttribute("href");if(h){var f=fix(h);if(f!==h)a.setAttribute("href",f);}' +
        'if(a.target==="_blank")a.target="_self";},true);' +
        'window.open=function(u){if(u&&/^https?:\\/\\//i.test(u))location.href=fix(u);return window;};' +
        'if(O){var pu=function(u){return (typeof u==="string"&&u.charAt(0)==="/"&&u.indexOf("/"+T+"/")!==0)?O+u:u;};' +
        'var ps=history.pushState,rs=history.replaceState;' +
        'history.pushState=function(s,t,u){var r=ps.call(history,s,t,pu(u));rep();return r;};' +
        'history.replaceState=function(s,t,u){var r=rs.call(history,s,t,pu(u));rep();return r;};}' +
        // 向壳汇报当前地址供「真实标签」按钮跨域取用；壳只信本 origin 且自行校验/还原目标
        'function rep(){try{parent.postMessage({pxNav:location.href},"*");}catch(e){}}' +
        'window.addEventListener("load",rep);window.addEventListener("popstate",rep);window.addEventListener("hashchange",rep);' +
        '})();</script>';
      html = /<head[^>]*>/i.test(html) ? html.replace(/<head[^>]*>/i, m => m + inject) : inject + html;
      return new Response(html, { status: resp.status, headers: out });
    }
    return new Response(resp.body, { status: resp.status, headers: out });
  },
};