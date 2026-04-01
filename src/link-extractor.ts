import { htmlToText } from 'html-to-text';
import axios from 'axios';
import type { ExtractedLink } from './types.js';

// 防封措施配置
const REQUEST_DELAY_MS = 500;      // 每次请求间隔500ms
const REQUEST_TIMEOUT_MS = 10000;  // 请求超时10秒
const MAX_CONCURRENT = 3;          // 最大并发请求数

// ============================================
// 过滤规则：明确区分要保留和要过滤的链接
// ============================================

// ✅ 要保留的域名（新闻/技术博客）
const ALLOWED_DOMAINS = [
  // 新闻/技术博客
  'lesswrong.com',
  'testingcatalog.com',
  'tanayj.com',
  'qwen.ai',
  'arxiv.org',
  'github.com',
  'medium.com',
  'dev.to',
  'hashnode.com',
  'news.ycombinator.com',
  // Substack publications
  'substack.com',
  // 'open.substack.com', // open.substack.com 是追踪重定向域名，应该过滤
  // AI新闻
  'venturebeat.com',
  'techcrunch.com',
  'theverge.com',
  'wired.com',
  'arstechnica.com',
  'engadget.com',
  'wired.com',
  'bloomberg.com',
  'reuters.com',
  'economist.com',
  'ft.com',
  // AI specific
  'artificialintelligence-news.com',
  'aisandroptic.com',
  'universal-schi.com',
  // AI/ML blogs
  'deepmind.com',
  'blog.google',
  'ai.google',
  'openai.com',
  'anthropic.com',
  'mistral.ai',
  'cohere.ai',
  'x.ai',
  // Industry blogs
  'engineering.fb.com',
  'blog.twitter.com',
  'blog.github.com',
  'code.facebook.com',
  // Misc tech
  'stack Overflow.com',
  'stackoverflow.com',
  'reddit.com',
  'HN',
];

// ❌ 要过滤的域名（推广/追踪/非新闻）
const BLOCKED_DOMAINS = [
  // 图片/静态资源
  'images.tldr.tech',
  'substackcdn.com',
  'licdn.com',
  // 追踪/推广链接
  'tracking.tldrnewsletter.com',
  'links.tldrnewsletter.com',
  'refer.tldr.tech',
  'hub.sparklp.co',
  'a.tldrnewsletter.com',
  'click.tldrnewsletter.com',
  'tldrnewsletter.com/web-version',
  // 工作链接
  'jobs.ashbyhq.com',
  'linkedin.com/jobs',
  'indeed.com',
  'glassdoor.com',
  // 社交媒体（混合内容，除非是分享的真正新闻）
  'linkedin.com/feed',
  'linkedin.com/in',
  'twitter.com/i/status',
  'x.com/i/status',
  // DeepLearning.AI 营销邮件相关
  'info.deeplearning.ai',
  'deeplearning.ai/ai-news',
  // 订阅/退订相关
  'tldr.tech',
  'tldr.tech/ai',
  'tldr.tech/tech',
  'refer.tldr.tech',
  // Substack app links
  'substack.com/app-link',
  'substack.com/@',
  // 其他追踪
  'sparklp.co',
  'ashbyhq.com',
  // 邮件相关
  'mail.google.com',
  'outlook.com',
  'qq.com',
];

// 需要解析重定向的域名列表
const REDIRECT_DOMAINS = [
  'tracking.tldrnewsletter.com',
  'links.tldrnewsletter.com',
  'refer.tldr.tech',
  'hub.sparklp.co',
  'a.tldrnewsletter.com',
  'click.tldrnewsletter.com',
];

// 判断URL是否需要解析重定向
function needsRedirectResolve(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    return REDIRECT_DOMAINS.some(d => hostname.includes(d));
  } catch {
    return false;
  }
}

// 解析单个URL的重定向
async function resolveRedirect(url: string): Promise<string> {
  // 先尝试直接解码追踪URL
  const decoded = decodeTrackingUrl(url);
  if (decoded !== url) {
    return decoded;
  }

  // 如果是追踪域名，发送HTTP请求获取真实URL
  if (!needsRedirectResolve(url)) {
    return url;
  }

  try {
    const response = await axios.head(url, {
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 0,
      validateStatus: (status) => status >= 300 && status < 400,
    });

    if (response.headers.location) {
      // 如果重定向到相对路径，拼接完整URL
      const location = response.headers.location;
      if (location.startsWith('/')) {
        const urlObj = new URL(url);
        return `${urlObj.protocol}//${urlObj.host}${location}`;
      }
      return location;
    }
  } catch (err: any) {
    // 如果是GET错误，尝试GET请求
    if (err.code === 'ECONREFUSED' || err.code === 'ENOTFOUND') {
      console.log(`解析失败 [${url}]: ${err.code}`);
      return url;
    }
    // 其他错误，忽略并返回原URL
  }

  return url;
}

// 带并发控制的批量解析重定向
async function resolveRedirectsSequentially(urls: string[]): Promise<string[]> {
  const results: string[] = [];
  let pendingDelay: Promise<void> = Promise.resolve();

  for (let i = 0; i < urls.length; i++) {
    const url = urls[i];

    // 等待之前的请求完成 + 延迟
    await pendingDelay;

    // 显示进度
    if ((i + 1) % 10 === 0) {
      console.log(`解析进度: ${i + 1}/${urls.length}`);
    }

    // 解析当前URL
    const resolved = await resolveRedirect(url);
    results.push(resolved);

    // 添加延迟（防封）
    pendingDelay = new Promise(resolve => setTimeout(resolve, REQUEST_DELAY_MS));
  }

  return results;
}

// 已知的推广/追踪链接模式
const PROMOTIONAL_PATTERNS = [
  // 推广类
  /utm_medium=paid/i,
  /utm_source=tldr/i,
  /utm_source=newsletter/i,
  /utm_campaign=advertise/i,
  /advertise\.tldr/i,
  /tldrnewsletter\.com\/web-version/i,
  /track\.click/i,
  /tracking=/i,
  /utm_[a-z]+=paid/i,
  /s_category=Paid/i,
  /s_source=Paid/i,
  /s_origin=Paid/i,

  // 短链接和追踪重定向
  /^https?:\/\/a\.tldr/i,
  /^https?:\/\/click\.tldr/i,
  /^https?:\/\/e\.tldr/i,

  // 明显的营销链接
  /campaign=.*advertis/i,
  /\/resources\/.*\?utm_/i,
];

// 有效的新闻/博客域名白名单
const VALID_NEWS_DOMAINS = [
  'tldrnewsletter.com',
  'substack.com',
  'lesswrong.com',
  'testingcatalog.com',
  'deeplearning.ai',
  'tanayj.com',
  'qwen.ai',
  'x.com',
  'twitter.com',
  'arxiv.org',
  'github.com',
  'medium.com',
  'dev.to',
  'hashnode.com',
  'news.ycombinator.com',
  'HN',
];

// 需要进一步验证的域名（可能有推广内容）
const SUSPICIOUS_DOMAINS = [
  'sonarsource.com',
];

function isPromotionalUrl(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    const fullUrl = url.toLowerCase();

    // 1. 先检查是否在黑名单域名中
    for (const blocked of BLOCKED_DOMAINS) {
      if (hostname.includes(blocked.toLowerCase()) || fullUrl.includes(blocked.toLowerCase())) {
        return true;
      }
    }

    // 2. 检查推广模式（utm_*=paid）
    if (/\butm_[a-z]+=paid\b/i.test(url)) {
      return true;
    }

    // 3. 检查是否有太多追踪参数的可疑域名
    const params = urlObj.searchParams;
    const utmParams = Array.from(params.keys()).filter(k => k.startsWith('utm_'));
    if (utmParams.length >= 3) {
      return true;
    }

    // 4. 推广链接常见特征
    if (/utm_source=tldr/i.test(url) && /utm_medium=paid/i.test(url)) {
      return true;
    }

    // 5. substack redirect 链接无法解析重定向，应该过滤
    if (/substack\.com\/redirect\//.test(url)) {
      return true;
    }

    // 6. email.mg*.substack.com 是邮件追踪像素，应该过滤
    if (/email\.mg[a-z0-9-]*\.substack\.com/.test(hostname)) {
      return true;
    }

    return false;
  } catch {
    return false;
  }
}

function isValidNewsUrl(url: string): boolean {
  try {
    const urlObj = new URL(url);
    const hostname = urlObj.hostname.toLowerCase();
    const fullUrl = url.toLowerCase();

    // 特殊处理 substack 域名：只接受文章路径 (/p/*)
    if (hostname.endsWith('.substack.com')) {
      // 排除 open.substack.com
      if (hostname.startsWith('open.')) {
        return false;
      }
      // 只接受包含 /p/ 的文章链接
      return fullUrl.includes('/p/');
    }

    // 1. 检查是否在白名单中（精确匹配或以 .${allowed} 结尾）
    for (const allowed of ALLOWED_DOMAINS) {
      const allowedLower = allowed.toLowerCase();
      if (hostname === allowedLower || hostname.endsWith('.' + allowedLower)) {
        return true;
      }
    }

    return false;
  } catch {
    return false;
  }
}

// 解码追踪链接中的真实URL
function decodeTrackingUrl(url: string): string {
  // 格式0: substack 订阅链接的 next 参数指向真实文章
  // 例如: https://importai.substack.com/subscribe?next=https%3A%2F%2Fimportai.substack.com%2Fp%2Fimport-ai-450...
  try {
    const urlObj = new URL(url);
    if (urlObj.hostname.endsWith('.substack.com') && urlObj.pathname === '/subscribe') {
      const nextParam = urlObj.searchParams.get('next');
      if (nextParam && nextParam.startsWith('http')) {
        return nextParam;
      }
    }
  } catch { }

  // 格式1: https://tracking.tldrnewsletter.com/CL0/https:%2F%2Freal-domain.com%2Fpath
  try {
    const trackingPrefix = 'tracking.tldrnewsletter.com/CL0/';
    if (url.includes(trackingPrefix)) {
      const encodedPart = url.substring(url.indexOf(trackingPrefix) + trackingPrefix.length);
      return decodeURIComponent(encodedPart);
    }

    // 格式2: 其他/CL0/格式
    if (url.includes('/CL0/')) {
      const parts = url.split('/CL0/');
      if (parts.length === 2) {
        return decodeURIComponent(parts[1]);
      }
    }

    // 格式3: substack redirect URL - base64编码的URL
    // 例如: https://substack.com/redirect/2/xxx?j=base64encodeddata 或带utm参数的格式
    const substackRedirectMatch = url.match(/substack\.com\/redirect\/[^?]+\?.*j=([A-Za-z0-9_-]+)/);
    if (substackRedirectMatch) {
      try {
        const base64Data = substackRedirectMatch[1];
        // 尝试URL-safe base64解码
        const standardBase64 = base64Data.replace(/-/g, '+').replace(/_/g, '/');
        const padded = standardBase64.padEnd(standardBase64.length + (4 - standardBase64.length % 4) % 4, '=');
        const decoded = Buffer.from(padded, 'base64').toString('utf8');
        // 解码后的格式是JSON，需要提取其中真正的URL
        const urlMatch = decoded.match(/"[el]":"([^"]+)"/) || decoded.match(/"redirect":"([^"]+)"/);
        if (urlMatch) {
          return urlMatch[1];
        }
        // 如果不是JSON格式，直接返回解码后的字符串（可能包含URL）
        if (decoded.startsWith('http')) {
          return decoded;
        }
      } catch {
        // 解码失败，忽略
      }
    }

    // 格式4: substack redirect URL (新格式，带额外路径如 /2/)
    // 例如: https://substack.com/redirect/2/xxx?j=... 或 https://substack.com/redirect/2/xxx?utm_source=...
    // 先尝试从路径中提取base64（substack redirect URL的base64在路径中）
    const substackPathMatch = url.match(/substack\.com\/redirect\/[^?]+\/([A-Za-z0-9_.-]+)/);
    if (substackPathMatch) {
      try {
        const base64Data = substackPathMatch[1];
        // 检查是否是有效的base64字符
        if (/^[A-Za-z0-9_.-]+$/.test(base64Data) && base64Data.length > 20) {
          const standardBase64 = base64Data.replace(/-/g, '+').replace(/_/g, '/');
          const padded = standardBase64.padEnd(standardBase64.length + (4 - standardBase64.length % 4) % 4, '=');
          const decoded = Buffer.from(padded, 'base64').toString('utf8');
          // 解码后是JSON格式，提取l字段（链接）
          const urlMatch = decoded.match(/"[el]":"([^"]+)"/);
          if (urlMatch) {
            return urlMatch[1];
          }
        }
      } catch {
        // 解码失败，忽略
      }
    }

    // 格式5: substack redirect URL带j=参数的情况
    // 例如: https://substack.com/redirect/xxx?j=eyJ1... (base64包含. - _等字符)
    const jParamMatch = url.match(/[?&]j=([A-Za-z0-9_.-]+)/);
    if (jParamMatch) {
      try {
        const base64Data = jParamMatch[1];
        const standardBase64 = base64Data.replace(/-/g, '+').replace(/_/g, '/');
        const padded = standardBase64.padEnd(standardBase64.length + (4 - standardBase64.length % 4) % 4, '=');
        const decoded = Buffer.from(padded, 'base64').toString('utf8');
        const urlMatch = decoded.match(/"[el]":"([^"]+)"/) || decoded.match(/"redirect":"([^"]+)"/);
        if (urlMatch) {
          return urlMatch[1];
        }
      } catch {
        // 解码失败，忽略
      }
    }
  } catch {
    // 解码失败返回原URL
  }
  return url;
}

// 清理URL中的追踪后缀
// 例如: https://github.com/NVIDIA/OpenShell?utm_source=tldrai/1/0100019cfbfc7090-.../UBL9VY5J8VE02aXkeE4pgmxdm564h_1txJHxY9lXMco=448
// 变成: https://github.com/NVIDIA/OpenShell?utm_source=tldrai
function cleanTrackingSuffix(url: string): string {
  try {
    const urlObj = new URL(url);
    const pathname = urlObj.pathname;

    // 追踪模式：/1/后跟字母数字-混合字符串/再跟base64字符串
    // 例如: /1/0100019cfbfc7090-76d4a50e-6081-4879-a8d3-aa10eb7ebc7b-000000/UBL9VY5J8VE02aXkeE4pgmxdm564h_1txJHxY9lXMco=448
    const trackingPathPattern = /\/\d[A-Za-z0-9_-]{5,100}\/[A-Za-z0-9_-]+=?$/;

    // 1. 先处理 pathname 末尾的追踪
    if (trackingPathPattern.test(pathname)) {
      urlObj.pathname = pathname.replace(trackingPathPattern, '');
      return urlObj.toString();
    }

    // 2. 处理 query string 中的追踪（追踪数据在参数值里）
    // 例如: ?utm_source=tldrai/1/0100019cfbfc7090-.../UBL9VY5J8VE02aXkeE4pgmxdm564h_1txJHxY9lXMco=448
    const paramNames = Array.from(urlObj.searchParams.keys());
    let modified = false;

    for (const name of paramNames) {
      const value = urlObj.searchParams.get(name) || '';
      // 追踪模式: /1/后跟字母数字-混合字符串/再跟base64=数字结尾
      // 例如: tldrai/1/0100019cfbfc7090-.../UBL9VY5J8VE02aXkeE4pgmxdm564h_1txJHxY9lXMco=448
      const trackingPattern = /\/1\/[A-Za-z0-9_-]{6,}\/[A-Za-z0-9_-]+=\d+$/;
      if (trackingPattern.test(value)) {
        // 移除追踪部分，保留原始值
        const cleanValue = value.replace(trackingPattern, '');
        urlObj.searchParams.set(name, cleanValue);
        modified = true;
      }
    }

    if (modified) {
      return urlObj.toString();
    }

    // 如果路径变成了空，清理一下
    if (urlObj.pathname === '/' || urlObj.pathname === '') {
      urlObj.pathname = '/';
    }
  } catch {
    // 解析失败，返回原URL
  }
  return url;
}

export function extractLinksFromHtml(html: string): string[] {
  const links: string[] = [];

  // 方法1: 使用html-to-text提取纯文本中的URL
  const text = htmlToText(html, {
    wordwrap: false,
    limits: {
      maxInputLength: 1000000,
    }
  });

  // 提取纯文本中的URL
  const urlRegex = /https?:\/\/[^\s<>"{}|\\^`\[\]]+/g;
  const matches = text.match(urlRegex) || [];
  links.push(...matches);

  // 方法2: 直接从HTML中提取href链接
  const hrefRegex = /href=["'](https?:\/\/[^"']+)["']/gi;
  let match;
  while ((match = hrefRegex.exec(html)) !== null) {
    links.push(match[1]);
  }

  return [...new Set(links)]; // 去重
}

export function filterLinks(links: string[]): string[] {
  return links
    .map(link => decodeTrackingUrl(link))           // 先解码追踪链接
    .map(link => cleanTrackingSuffix(link))          // 再清理追踪后缀
    .filter(link => isValidNewsUrl(link))           // 过滤只保留新闻链接
    .filter(link => !isPromotionalUrl(link))        // 过滤推广链接
    .map(link => {
      // 清理URL：移除空白字符
      return link.trim();
    })
    .filter(link => link.length > 0);
}

export function extractLinksFromEmail(
  html: string,
  emailInfo: { from: string; subject: string; date: string }
): ExtractedLink[] {
  const rawLinks = extractLinksFromHtml(html);
  const validLinks = filterLinks(rawLinks);

  return validLinks.map(url => ({
    url,
    sourceEmail: emailInfo.from,
    emailSubject: emailInfo.subject,
    emailDate: emailInfo.date
  }));
}

// 解析ExtractedLink数组中的重定向URL
export async function resolveExtractedLinksRedirects(
  links: ExtractedLink[]
): Promise<ExtractedLink[]> {
  // 获取需要解析的URL列表
  const urlsToResolve = links.map(l => l.url);
  console.log(`\n开始解析 ${urlsToResolve.length} 个链接的重定向...`);

  // 解析重定向
  const resolvedUrls = await resolveRedirectsSequentially(urlsToResolve);

  // 更新links数组
  const updatedLinks = links.map((link, i) => ({
    ...link,
    url: resolvedUrls[i]
  }));

  // 解析后再次清理追踪后缀并过滤
  const finalLinks = updatedLinks
    .map(link => ({ ...link, url: cleanTrackingSuffix(link.url) }))
    .filter(link => !isPromotionalUrl(link.url));

  const removedCount = updatedLinks.length - finalLinks.length;
  if (removedCount > 0) {
    console.log(`解析后过滤掉 ${removedCount} 个推广链接`);
  }

  return finalLinks;
}
