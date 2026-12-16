// No network access. A link opens a draft that the reviewer must submit on GitHub.
export const MAX_COMMENT = 200;
const issues = 'https://github.com/Kookutility/axon-lab-review/issues';
const publicIds = new Set(['camera','tractor','island','sailboat','prism','pool']);

function reviewKey(item) {
  const scene = item?.kind === 'scene';
  if (!item || typeof item.id !== 'string' ||
      !(scene ? /^scene-[a-z0-9-]{1,36}$/.test(item.id)
              : (item.kind === undefined || item.kind === 'model') && publicIds.has(item.id)) ||
      typeof item.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(item.sha256) ||
      typeof item.name !== 'string' || !/^[\p{L}\p{N}][\p{L}\p{M}\p{N} ()·-]{0,39}$/u.test(item.name) ||
      item.name !== item.name.trim()) throw new TypeError('Invalid gallery entry');
  // Search a single alphanumeric title token. The full file digest is in the body.
  const id = item.id.replaceAll('z', 'zz').replaceAll('-', 'zx');
  return 'axonv1' + (scene ? 's' : 'm') + id + item.sha256.slice(0,24);
}

export function reviewsURL(item) {
  const url = new URL(issues);
  url.searchParams.set('q', 'is:issue in:title ' + reviewKey(item));
  return url.href;
}

export function buildReviewURL(item, score, comment = '') {
  const key = reviewKey(item);
  if (!Number.isInteger(score) || score < 1 || score > 5) throw new RangeError('Invalid rating');
  if (typeof comment !== 'string' ||
      /[\p{Cs}\x00-\x08\x0b\x0c\x0e-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(comment)) {
    throw new TypeError('Invalid comment');
  }
  if (comment.length > MAX_COMMENT) throw new RangeError('Comment too long');
  // Code fences and literal escapes keep user text out of markup and mention syntax.
  // Prefix every line to prevent slash commands, including after an embedded newline.
  const content = comment.replace(/\r\n?/g, '\n').replace(/[\\@\x60]/g, ch =>
    ch === '\\' ? '\\\\' : ch === '@' ? '\\x40' : '\\x60');
  const body = [
    'AXON review v1', (item.kind === 'scene' ? 'Scene ' : 'Asset ') + item.id,
    'SHA256 ' + item.sha256, 'Rating ' + score + '/5',
    '', '의견', '\x60\x60\x60text', ...content.split('\n').map(line => '| ' + line), '\x60\x60\x60'
  ].join('\n');
  const url = new URL(issues + '/new');
  const category = item.kind === 'scene' ? '시뮬레이션' : '모델';
  url.searchParams.set('title', category + ' · ' + item.name + ' · ' + score + '/5 [' + key + ']');
  url.searchParams.set('body', body);
  return url.href;
}
