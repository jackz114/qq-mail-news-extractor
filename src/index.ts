import { loadConfig, getDefaultConfig, saveConfig } from './config.js';
import { fetchEmails } from './email-fetcher.js';
import { resolveExtractedLinksRedirects } from './link-extractor.js';
import clipboard from 'clipboardy';

async function main() {
  console.log('=== QQ邮箱新闻链接提取器 ===\n');

  let config = await loadConfig();

  // 如果没有配置，使用交互式引导
  if (!config.email.user || config.email.user === 'your-qq-number@qq.com') {
    console.log('首次运行，引导配置...\n');

    const readline = await import('readline');
    const rl = readline.createInterface({
      input: process.stdin,
      output: process.stdout
    });

    const question = (q: string): Promise<string> => new Promise(resolve => rl.question(q, resolve));

    console.log('请输入QQ邮箱配置:');
    const user = await question('邮箱地址 (your-number@qq.com): ');
    const password = await question('IMAP授权码 (不是密码!): ');
    const daysStr = await question('获取最近几天的邮件 (默认7): ');
    const days = parseInt(daysStr) || 7;

    rl.close();

    config.email.user = user.trim();
    config.email.password = password.trim();
    config.filter.days = days;

    // 保存配置
    await saveConfig(config);
    console.log('\n配置已保存到 config.json');
  }

  // 打印当前配置
  console.log('\n当前配置:');
  console.log(`- 邮箱: ${config.email.user}`);
  console.log(`- 文件夹: ${config.filter.folder}`);
  console.log(`- 发件人: ${config.filter.senders.join(', ')}`);

  if (config.filter.startDate && config.filter.endDate) {
    console.log(`- 日期范围: ${config.filter.startDate} 至 ${config.filter.endDate}`);
  } else {
    console.log(`- 最近 ${config.filter.days} 天`);
  }

  // 获取邮件
  console.log('\n正在连接邮箱并获取邮件...\n');

  try {
    const result = await fetchEmails(config.email, config.filter);

    if (result.errors.length > 0) {
      console.log('\n警告/错误:');
      result.errors.forEach(e => console.log(`  - ${e}`));
    }

    if (result.links.length === 0) {
      console.log('\n没有找到符合条件的链接');
      return;
    }

    // 去重
    const uniqueUrls = [...new Set(result.links.map(l => l.url))];

    console.log(`\n初步找到 ${uniqueUrls.length} 个链接，开始解析重定向...\n`);

    // 解析重定向（这可能需要一些时间）
    const resolvedLinks = await resolveExtractedLinksRedirects(result.links);
    const finalUrls = [...new Set(resolvedLinks.map(l => l.url))];

    console.log(`\n解析完成，最终得到 ${finalUrls.length} 个有效链接:\n`);

    // 根据输出格式输出
    let output: string;
    switch (config.outputFormat) {
      case 'json':
        const jsonOutput = resolvedLinks.map(l => ({
          url: l.url,
          source: l.sourceEmail,
          subject: l.emailSubject,
          date: l.emailDate
        }));
        output = JSON.stringify(jsonOutput, null, 2);
        break;
      case 'n8n':
        // n8n webhook 格式
        const n8nPayload = {
          links: finalUrls.map(url => ({ url })),
          metadata: {
            source: 'qq-mail-extractor',
            timestamp: new Date().toISOString(),
            emailsProcessed: result.emailsProcessed
          }
        };
        output = JSON.stringify(n8nPayload, null, 2);
        break;
      default:
        // text格式
        output = finalUrls.join('\n');
    }

    console.log(output);

    // 复制到剪贴板
    try {
      // text格式才复制到剪贴板（方便粘贴到n8n）
      if (config.outputFormat === 'text' || config.outputFormat === 'n8n') {
        await clipboard.write(finalUrls.join('\n'));
        console.log('\n链接已复制到剪贴板!');
      }
    } catch (e) {
      console.log('\n复制到剪贴板失败，请手动复制上面的链接');
    }

  } catch (err) {
    console.error('\n错误:', err);
    process.exit(1);
  }
}

main();
