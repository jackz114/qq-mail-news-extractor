export interface EmailConfig {
  user: string;        // QQ邮箱账号
  password: string;   // IMAP授权码
  host: string;        // IMAP服务器地址
  port: number;        // IMAP端口
  tls: boolean;        // 是否使用TLS
}

export interface FilterConfig {
  senders: string[];   // 发件人列表
  days: number;         // 最近几天
  startDate?: string;   // 精确开始日期 (YYYY-MM-DD)
  endDate?: string;     // 精确结束日期 (YYYY-MM-DD)
  folder: string;       // 邮件文件夹
}

export interface ExtractedLink {
  url: string;
  sourceEmail: string;
  emailDate: string;
  emailSubject: string;
}

export interface ExtractorConfig {
  email: EmailConfig;
  filter: FilterConfig;
  outputFormat: 'json' | 'text' | 'n8n';
}
