import Imap from 'imap';
import { simpleParser } from 'mailparser';
import type { EmailConfig, FilterConfig, ExtractedLink } from './types.js';
import { extractLinksFromEmail } from './link-extractor.js';

export interface FetchResult {
  links: ExtractedLink[];
  emailsProcessed: number;
  errors: string[];
}

export async function fetchEmails(
  emailConfig: EmailConfig,
  filterConfig: FilterConfig
): Promise<FetchResult> {
  return new Promise((resolve, reject) => {
    const result: FetchResult = {
      links: [],
      emailsProcessed: 0,
      errors: []
    };

    // 计算日期范围
    let startDate: Date;
    let endDate: Date = new Date();

    if (filterConfig.startDate && filterConfig.endDate) {
      // 使用精确日期范围
      startDate = new Date(filterConfig.startDate);
      endDate = new Date(filterConfig.endDate);
      // 设置结束日期为当天的23:59:59
      endDate.setHours(23, 59, 59, 999);
    } else {
      // 使用相对天数
      startDate = new Date();
      startDate.setDate(startDate.getDate() - filterConfig.days);
      startDate.setHours(0, 0, 0, 0);
    }

    const imap = new Imap({
      user: emailConfig.user,
      password: emailConfig.password,
      host: emailConfig.host,
      port: emailConfig.port,
      tls: emailConfig.tls,
      authTimeout: 30000,
    });

    imap.on('alert', (msg) => {
      console.log('IMAP Alert:', msg);
    });

    imap.on('close', (hadError) => {
      console.log('IMAP 连接关闭, hadError:', hadError);
    });

    function openInbox(cb: (err: Error | null) => void) {
      console.log('正在打开邮箱文件夹:', filterConfig.folder);
      imap.openBox(filterConfig.folder, true, cb);
    }

    imap.once('ready', () => {
      console.log('IMAP 连接就绪');
      openInbox((err) => {
        if (err) {
          imap.end();
          reject(err);
          return;
        }

        // 获取所有邮件
        console.log('获取文件夹内所有邮件...\n');

        imap.search(['ALL'], (err: Error | null, allUids: number[]) => {
          if (err) {
            console.error('搜索失败:', err);
            imap.end();
            reject(err);
            return;
          }

          console.log(`文件夹内共有 ${allUids.length} 封邮件`);

          if (allUids.length === 0) {
            imap.end();
            resolve(result);
            return;
          }

          // 获取所有邮件的完整内容并解析发件人
          console.log('正在获取并解析邮件...');
          const fetch = imap.fetch(allUids, {
            bodies: '',
            struct: true
          });

          fetch.on('error', (err: Error) => {
            console.error('获取邮件失败:', err);
          });

          fetch.on('message', (msg: any) => {
            msg.on('body', (stream: any) => {
              simpleParser(stream as any, (err: Error | null, mail: any) => {
                if (err) {
                  result.errors.push(`解析邮件失败: ${err.message}`);
                  return;
                }

                result.emailsProcessed++;

                // 检查发件人是否匹配
                const fromEmail = mail.from?.value?.[0]?.address || '';
                const isMatched = filterConfig.senders.some(s =>
                  s.toLowerCase() === fromEmail.toLowerCase()
                );

                if (!isMatched) {
                  return;
                }

                // 检查日期是否在范围内
                if (mail.date) {
                  const emailDate = new Date(mail.date);
                  if (emailDate < startDate || emailDate > endDate) {
                    return;
                  }
                }

                // 提取链接
                if (mail.html) {
                  const emailInfo = {
                    from: mail.from?.text || fromEmail || 'unknown',
                    subject: mail.subject || 'no subject',
                    date: mail.date?.toISOString() || new Date().toISOString()
                  };
                  const links = extractLinksFromEmail(mail.html, emailInfo);
                  result.links.push(...links);
                }
              });
            });
          });

          fetch.once('end', () => {
            console.log(`处理完成: ${result.emailsProcessed} 封邮件, 提取 ${result.links.length} 个链接`);
            imap.end();
            resolve(result);
          });
        });
      });
    });

    imap.once('error', (err) => {
      reject(err);
    });

    imap.connect();
    console.log('正在连接到 IMAP 服务器...');
  });
}
