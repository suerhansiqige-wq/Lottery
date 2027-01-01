// 期号跨年进位工具（2027-01-01 用户反馈跨年期号显示错误后新增）：
// 期号=两位年份+三位序号，元旦序号归零（26365 的下一期是 27001，不是 26366）。
// 下一期按本机日期年份判断进位；前一期序号为001时回查数据里上一年的最后一期。
export function nextIssueOf(lastIssue) {
  const n = Number(lastIssue);
  if (!Number.isFinite(n) || n <= 0) return '';
  const yy = Math.floor(n / 1000);
  const nowYY = new Date().getFullYear() % 100;
  if (nowYY > yy) return String(nowYY * 1000 + 1);
  return String(n + 1);
}

export function prevIssueOf(issue, data) {
  const n = Number(issue);
  if (!Number.isFinite(n) || n <= 0) return '';
  const seq = n % 1000;
  if (seq > 1) return String(n - 1);
  const yy = Math.floor(n / 1000);
  if (Array.isArray(data)) {
    for (let i = data.length - 1; i >= 0; i--) {
      const row = data[i];
      if (row && Math.floor(Number(row.issue) / 1000) < yy) return String(row.issue);
    }
  }
  return String(n - 1);
}
