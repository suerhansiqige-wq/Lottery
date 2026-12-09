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
    if (!url.pathname.startsWith(PREFIX)) return new Response('forbidden', { status: 403 });
    const raw = url.pathname.slice(PREFIX.length) + url.search;
    if (!/^https?:\/\//i.test(raw)) return new Response('bad target', { status: 400 });
    let target;
    try { target = new URL(raw); } catch { return new Response('bad target', { status: 400 }); }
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
    let resp;
    try {
      resp = await fetch(target.toString(), {
        method: req.method,
        headers,
        body: hasBody ? req.body : undefined,
        redirect: 'manual',
      });
    } catch (e) {
      return new Response('proxy fetch failed: ' + e.message, { status: 502 });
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
      let html = await resp.text();
      // 站内新标签一律改当前页
      html = html.replace(/target\s*=\s*(['"])_blank\1/gi, 'target=$1_self$1');
      // 绝对/协议相对链接改走代理，保持整站浏览不跳出
      html = html.replace(/(href|src|action)\s*=\s*(['"])(https?:\/\/[^'"]+)\2/gi,
        (s, a, q, u) => a + '=' + q + PREFIX + u + q);
      html = html.replace(/(href|src|action)\s*=\s*(['"])\/\/([^'"]+)\2/gi,
        (s, a, q, u) => a + '=' + q + PREFIX + 'https://' + u + q);
      // meta refresh 跳转
      html = html.replace(/(<meta[^>]*http-equiv\s*=\s*['"]?refresh['"]?[^>]*content\s*=\s*['"][^'"]*url=)([^'">]+)/gi,
        (s, p, u) => { try { return p + PREFIX + new URL(u.trim(), target).toString(); } catch { return s; } });
      return new Response(html, { status: resp.status, headers: out });
    }
    return new Response(resp.body, { status: resp.status, headers: out });
  },
};