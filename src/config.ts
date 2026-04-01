import { promises as fs } from 'fs';
import path from 'path';
import type { ExtractorConfig } from './types.js';

const CONFIG_PATH = path.join(process.cwd(), 'config.json');

export async function loadConfig(): Promise<ExtractorConfig> {
  try {
    const content = await fs.readFile(CONFIG_PATH, 'utf-8');
    return JSON.parse(content);
  } catch {
    console.error('配置文件不存在，请创建 config.json');
    process.exit(1);
  }
}

export async function saveConfig(config: ExtractorConfig): Promise<void> {
  await fs.writeFile(CONFIG_PATH, JSON.stringify(config, null, 2), 'utf-8');
}

export function getDefaultConfig(): ExtractorConfig {
  return {
    email: {
      user: 'your-qq-number@qq.com',
      password: 'your-imap-auth-code',
      host: 'imap.qq.com',
      port: 993,
      tls: true
    },
    filter: {
      senders: [
        'dan@tldrnewsletter.com',
        'bensbites@substack.com',
        'importai@substack.com',
        'events@deeplearning.ai'
      ],
      days: 7,
      folder: 'INBOX'
    },
    outputFormat: 'text'
  };
}
