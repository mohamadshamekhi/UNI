import { Logger, Module, OnApplicationBootstrap, OnModuleDestroy } from '@nestjs/common';
import { AclModule } from '../acl/acl.module.js';
import { FilesModule } from '../files/files.module.js';
import { PaymentsModule } from '../payments/payments.module.js';
import { CallsService } from './calls.service.js';
import { CertificatesService } from './certificates.service.js';
import { EventsService } from './events.service.js';
import { ForumService } from './forum.service.js';
import { EventsAdminController, EventsController, NewsAdminController, NewsFeedController, NewsPublicFilesController } from './news.controller.js';
import { NewsService } from './news.service.js';
import { SessionsService } from './sessions.service.js';

@Module({
  imports: [AclModule, FilesModule, PaymentsModule],
  providers: [NewsService, EventsService, CertificatesService, ForumService, SessionsService, CallsService],
  controllers: [NewsFeedController, NewsPublicFilesController, NewsAdminController, EventsController, EventsAdminController],
  exports: [NewsService, EventsService, CertificatesService, ForumService, SessionsService, CallsService],
})
export class NewsModule implements OnApplicationBootstrap, OnModuleDestroy {
  private readonly logger = new Logger('NewsSchedule');
  private timer?: NodeJS.Timeout;

  constructor(private readonly news: NewsService) {}

  /** NWS-07: publish scheduled posts and archive expired ones every minute (MAINTENANCE=off disables). */
  onApplicationBootstrap() {
    if (process.env.MAINTENANCE === 'off') return;
    this.timer = setInterval(() => void this.news.sweep().catch((err) => this.logger.error({ err }, 'news sweep failed')), 60_000);
    this.timer.unref();
  }

  onModuleDestroy() {
    clearInterval(this.timer);
  }
}
