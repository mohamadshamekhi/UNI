import { Body, Controller, Delete, Get, HttpCode, Param, ParseUUIDPipe, Patch, Post, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import type { Response } from 'express';
import { Public, TenantScoped } from '../../common/auth/decorators.js';
import { AppError } from '../../common/errors/app-error.js';
import { PageQuery, ReasonBody } from '../../common/http/dto.js';
import type { Audience, EventStatus, NewsStatus, PaperFlow, RegistrationRule } from '../../database/schema.js';
import { FilesService } from '../files/files.service.js';
import { CertificatesService } from './certificates.service.js';
import { EventsService } from './events.service.js';
import type { ApplicationStatus } from '../../database/schema.js';
import { CallsService } from './calls.service.js';
import { ForumService } from './forum.service.js';
import { NewsService, type ChannelRole } from './news.service.js';
import { SessionsService } from './sessions.service.js';

const POLICIES = ['direct', 'single', 'multi'] as const;
const CHANNEL_ROLES: ChannelRole[] = ['author', 'approver', 'publisher'];
const NEWS_STATUSES: NewsStatus[] = ['draft', 'pending_approval', 'approved', 'scheduled', 'published', 'archived', 'deleted'];
const EVENT_STATUSES: EventStatus[] = ['published', 'registration_open', 'registration_closed', 'held', 'cancelled'];

class ChannelBody {
  @IsString() @IsNotEmpty() @MaxLength(120) nameFa: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsUUID() unitId?: string;
  @IsIn(POLICIES) policy: (typeof POLICIES)[number];
  @IsOptional() @IsInt() @Min(1) @Max(5) approvalsRequired?: number;
}

class ChannelPatch {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(120) nameFa?: string;
  @IsOptional() @IsString() @MaxLength(500) description?: string;
  @IsOptional() @IsIn(POLICIES) policy?: (typeof POLICIES)[number];
  @IsOptional() @IsInt() @Min(1) @Max(5) approvalsRequired?: number;
  @IsOptional() @IsBoolean() active?: boolean;
}

class ChannelMemberBody {
  @IsUUID() membershipId: string;
  @IsIn(CHANNEL_ROLES) role: ChannelRole;
}

class PostBody {
  @IsUUID() channelId: string;
  @IsString() @IsNotEmpty() @MaxLength(300) title: string;
  @IsOptional() @IsString() @MaxLength(1000) summary?: string;
  @IsOptional() @IsString() @MaxLength(200_000) bodyHtml?: string;
  @IsOptional() @IsUUID() coverFileId?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) attachmentFileIds?: string[];
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(15) @IsString({ each: true }) @MaxLength(40, { each: true }) tags?: string[];
  @IsOptional() @IsString() @MaxLength(300) source?: string;
  @IsObject() audience: Audience;
  @IsOptional() @IsDateString() expireAt?: string | null;
}

class PostPatch {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(1000) summary?: string;
  @IsOptional() @IsString() @MaxLength(200_000) bodyHtml?: string;
  @IsOptional() @IsUUID() coverFileId?: string | null;
  @IsOptional() @IsArray() @ArrayMaxSize(20) @IsUUID('all', { each: true }) attachmentFileIds?: string[];
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsArray() @ArrayMaxSize(15) @IsString({ each: true }) @MaxLength(40, { each: true }) tags?: string[];
  @IsOptional() @IsString() @MaxLength(300) source?: string;
  @IsOptional() @IsObject() audience?: Audience;
  @IsOptional() @IsDateString() expireAt?: string | null;
}

class NoteBody {
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

class RequiredNoteBody {
  @IsString() @IsNotEmpty() @MaxLength(1000) note: string;
}

class PublishBody {
  @IsOptional() @IsDateString() publishAt?: string;
  @IsOptional() @IsDateString() expireAt?: string | null;
  @IsOptional() @IsBoolean() notify?: boolean;
}

class FeedQuery extends PageQuery {
  @IsOptional() @IsString() @MaxLength(100) q?: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsUUID() channelId?: string;
  @IsOptional() @IsString() @MaxLength(40) tag?: string;
}

class ManageQuery extends PageQuery {
  @IsOptional() @IsIn(NEWS_STATUSES) status?: NewsStatus;
  @IsOptional() @IsUUID() channelId?: string;
}

class EventBody {
  @IsString() @IsNotEmpty() @MaxLength(300) title: string;
  @IsOptional() @IsString() @MaxLength(200_000) descriptionHtml?: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsString() @MaxLength(200) organizer?: string;
  @IsOptional() @IsUUID() organizerUnitId?: string | null;
  @IsDateString() startsAt: string;
  @IsDateString() endsAt: string;
  @IsOptional() @IsString() @MaxLength(300) location?: string;
  @IsOptional() @IsString() @MaxLength(500) onlineUrl?: string;
  @IsOptional() @IsUUID() coverFileId?: string | null;
  @IsIn(['own_tenant', 'selected_tenants', 'public']) visibility: 'own_tenant' | 'selected_tenants' | 'public';
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) visibleTenantIds?: string[];
  @IsObject() registrationRule: RegistrationRule;
  @IsOptional() @IsInt() @Min(1) @Max(100_000) capacity?: number | null;
  @IsOptional() @IsBoolean() waitlist?: boolean;
  @IsOptional() @IsDateString() registrationDeadline?: string | null;
  @IsOptional() @IsBoolean() requiresApproval?: boolean;
  @IsOptional() @IsBoolean() allowCancel?: boolean;
  @IsOptional() @IsArray() form?: unknown[];
  @IsOptional() @IsUUID() newsPostId?: string | null;
  @IsOptional() @IsInt() @Min(1000) @Max(100_000_000_000) feeAmount?: number | null;
  /** companions (EVT-11): whether they are allowed, what one costs and how many */
  @IsOptional() @IsBoolean() companionsEnabled?: boolean;
  @IsOptional() @IsBoolean() forumEnabled?: boolean;
  @IsOptional() @IsIn(['registered', 'members']) forumWriters?: 'registered' | 'members';
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000_000) companionFee?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10) companionMax?: number;
  @IsOptional() @IsUUID() paperTrackId?: string | null;
  @IsOptional() @IsDateString() paperDeadline?: string | null;
  @IsOptional() @IsObject() paperRule?: RegistrationRule | null;
  @IsOptional() @IsObject() paperFlow?: PaperFlow | null;
}

class EventPatch {
  @IsOptional() @IsString() @IsNotEmpty() @MaxLength(300) title?: string;
  @IsOptional() @IsString() @MaxLength(200_000) descriptionHtml?: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string;
  @IsOptional() @IsString() @MaxLength(200) organizer?: string;
  @IsOptional() @IsUUID() organizerUnitId?: string | null;
  @IsOptional() @IsDateString() startsAt?: string;
  @IsOptional() @IsDateString() endsAt?: string;
  @IsOptional() @IsString() @MaxLength(300) location?: string;
  @IsOptional() @IsString() @MaxLength(500) onlineUrl?: string;
  @IsOptional() @IsUUID() coverFileId?: string | null;
  @IsOptional() @IsIn(['own_tenant', 'selected_tenants', 'public']) visibility?: 'own_tenant' | 'selected_tenants' | 'public';
  @IsOptional() @IsArray() @ArrayMaxSize(50) @IsUUID('all', { each: true }) visibleTenantIds?: string[];
  @IsOptional() @IsObject() registrationRule?: RegistrationRule;
  @IsOptional() @IsInt() @Min(1) @Max(100_000) capacity?: number | null;
  @IsOptional() @IsBoolean() waitlist?: boolean;
  @IsOptional() @IsDateString() registrationDeadline?: string | null;
  @IsOptional() @IsBoolean() requiresApproval?: boolean;
  @IsOptional() @IsBoolean() allowCancel?: boolean;
  @IsOptional() @IsArray() form?: unknown[];
  @IsOptional() @IsUUID() newsPostId?: string | null;
  @IsOptional() @IsInt() @Min(1000) @Max(100_000_000_000) feeAmount?: number | null;
  /** companions (EVT-11): whether they are allowed, what one costs and how many */
  @IsOptional() @IsBoolean() companionsEnabled?: boolean;
  @IsOptional() @IsBoolean() forumEnabled?: boolean;
  @IsOptional() @IsIn(['registered', 'members']) forumWriters?: 'registered' | 'members';
  @IsOptional() @IsInt() @Min(0) @Max(100_000_000_000) companionFee?: number;
  @IsOptional() @IsInt() @Min(1) @Max(10) companionMax?: number;
  @IsOptional() @IsUUID() paperTrackId?: string | null;
  @IsOptional() @IsDateString() paperDeadline?: string | null;
  @IsOptional() @IsObject() paperRule?: RegistrationRule | null;
  @IsOptional() @IsObject() paperFlow?: PaperFlow | null;
  @IsOptional() @IsObject() page?: object | null;
}

class EventStatusBody {
  @IsIn(EVENT_STATUSES) status: EventStatus;
  @IsOptional() @IsString() @MaxLength(1000) reason?: string;
}

class EventsQuery extends PageQuery {
  @IsOptional() @Transform(({ value }) => value === true || value === 'true' || value === '1') @IsBoolean() upcoming?: boolean;
}

/** The basket itself is checked by zod in the service (EVT-10/11); here it only has to arrive. */
class RegisterBody {
  @IsOptional() @IsObject() answers?: Record<string, unknown>;
  @IsOptional() @IsObject() basket?: Record<string, unknown>;
}

/** The whole day list of a conference, saved at once. */
class DaysBody {
  @IsArray() @ArrayMaxSize(30) days: unknown[];
}

class DecideBody {
  @IsBoolean() approve: boolean;
}

class CallDecisionBody {
  @IsBoolean() approve: boolean;
  @IsOptional() @IsString() @MaxLength(1000) note?: string;
}

class AttendanceBody {
  @IsBoolean() attended: boolean;
}

/** EVT-14: the forum. Bodies are plain text; the service checks their length. */
class TopicBody {
  @IsString() @MaxLength(200) title: string;
  @IsString() @MaxLength(5000) body: string;
  @IsOptional() @IsString() @MaxLength(60) category?: string;
}

class ForumPostBody {
  @IsString() @MaxLength(5000) body: string;
  @IsOptional() @IsUUID() parentId?: string;
}

class ReportBody {
  @IsString() @MaxLength(500) reason: string;
}

class ModerateTopicBody {
  @IsOptional() @IsBoolean() pinned?: boolean;
  @IsOptional() @IsBoolean() locked?: boolean;
  @IsOptional() @IsBoolean() hidden?: boolean;
}

class HiddenBody {
  @IsBoolean() hidden: boolean;
}

class AnswerBody {
  @IsBoolean() isAnswer: boolean;
}

class ReportActionBody {
  @IsIn(['kept', 'removed']) action: 'kept' | 'removed';
}

class ApplicationsQuery {
  @IsOptional() @IsUUID() callId?: string;
  @IsOptional() @IsIn(['submitted', 'needs_fix', 'approved', 'awaiting_payment', 'paid', 'rejected', 'cancelled']) status?: ApplicationStatus;
}

class CertificateIssueBody {
  @IsIn(['participation', 'workshop', 'paper', 'review']) kind: string;
  @IsOptional() @IsUUID() refId?: string;
  @IsOptional() @IsBoolean() attendedOnly?: boolean;
  @IsOptional() @IsBoolean() companions?: boolean;
  @IsOptional() @IsArray() @ArrayMaxSize(2000) registrationIds?: string[];
  @IsOptional() @IsString() @MaxLength(300) note?: string;
}

/** A badge scanned at the gate, at a workshop door or at the lunch table (EVT-12). */
class ScanBody {
  @IsString() @MaxLength(32) code: string;
}

class CheckinBody {
  @IsString() @MaxLength(32) code: string;
  @IsIn(['entry', 'workshop', 'addon']) kind: 'entry' | 'workshop' | 'addon';
  @IsOptional() @IsUUID() refId?: string;
  @IsOptional() @IsString() @MaxLength(200) note?: string;
}

async function sendFile(res: Response, files: FilesService, file: Parameters<FilesService['read']>[0], cache: string, download = false) {
  const data = await files.read(file);
  res.setHeader('Content-Type', file.mimeType);
  const name = encodeURIComponent(file.originalName ?? 'file');
  res.setHeader('Content-Disposition', `${download ? 'attachment' : 'inline'}; filename="${name}"; filename*=UTF-8''${name}`);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Cache-Control', cache);
  res.setHeader('Content-Security-Policy', "default-src 'none'; sandbox");
  res.send(data);
}

/** Readers: feed, search and detail — anonymous visitors see public posts only (NWS-10). */
@ApiTags('news')
@Public()
@TenantScoped({ membership: 'any' })
@Controller('v1')
export class NewsFeedController {
  constructor(private readonly news: NewsService) {}

  @Get('news')
  feed(@Query() q: FeedQuery) {
    return this.news.feed(q);
  }

  @Get('news/:slug')
  detail(@Param('slug') slug: string) {
    return this.news.detail(slug);
  }
}

/** Header-less file routes for <img> tags: public posts' files and visible events' covers. */
@ApiTags('news')
@Public()
@Controller('v1/tenants/:tenant')
export class NewsPublicFilesController {
  constructor(
    private readonly news: NewsService,
    private readonly events: EventsService,
    private readonly certificates: CertificatesService,
    private readonly files: FilesService,
  ) {}

  @Get('news/:slug/files/:fileId')
  async file(@Param('tenant') tenant: string, @Param('slug') slug: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Res() res: Response) {
    const f = await this.news.publicFile(tenant, slug, fileId);
    await sendFile(res, this.files, f, 'public, max-age=300');
  }

  @Get('events/:id/files/:fileId')
  async pageFile(@Param('tenant') tenant: string, @Param('id', ParseUUIDPipe) id: string, @Param('fileId', ParseUUIDPipe) fileId: string, @Query('download') download: string | undefined, @Res() res: Response) {
    const f = await this.events.pageFile(tenant, id, fileId);
    await sendFile(res, this.files, f, 'public, max-age=300', download === '1');
  }

  /** The artwork of a certificate template, so a certificate can be laid over it. */
  @Get('certificate-templates/:templateId/background')
  async certificateBackground(@Param('tenant') tenant: string, @Param('templateId', ParseUUIDPipe) templateId: string, @Res() res: Response) {
    const f = await this.certificates.background(tenant, templateId);
    await sendFile(res, this.files, f, 'public, max-age=300');
  }

  @Get('events/:id/cover')
  async cover(@Param('tenant') tenant: string, @Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const f = await this.events.coverFile(tenant, id);
    await sendFile(res, this.files, f, 'public, max-age=300');
  }
}

/** Channels, editing and the publishing workflow. */
@ApiTags('news')
@ApiBearerAuth()
@TenantScoped()
@Controller('v1/admin')
export class NewsAdminController {
  constructor(private readonly news: NewsService) {}

  @Get('news-channels')
  channels() {
    return this.news.channels();
  }

  @Post('news-channels')
  createChannel(@Body() body: ChannelBody) {
    return this.news.createChannel(body);
  }

  @Patch('news-channels/:id')
  updateChannel(@Param('id', ParseUUIDPipe) id: string, @Body() body: ChannelPatch) {
    return this.news.updateChannel(id, body);
  }

  @Get('news-channels/:id/members')
  members(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.channelMembers(id);
  }

  @Post('news-channels/:id/members')
  addMember(@Param('id', ParseUUIDPipe) id: string, @Body() body: ChannelMemberBody) {
    return this.news.addChannelMember(id, body.membershipId, body.role);
  }

  @Delete('news-channels/:id/members/:membershipId/:role')
  removeMember(@Param('id', ParseUUIDPipe) id: string, @Param('membershipId', ParseUUIDPipe) membershipId: string, @Param('role') role: string) {
    if (!CHANNEL_ROLES.includes(role as ChannelRole)) throw new AppError('VALIDATION_FAILED', { field: 'role' });
    return this.news.removeChannelMember(id, membershipId, role as ChannelRole);
  }

  @Get('news')
  list(@Query() q: ManageQuery) {
    return this.news.manageList(q);
  }

  @Post('news')
  async create(@Body() body: PostBody) {
    const p = await this.news.create(body);
    return this.news.manageGet(p.id);
  }

  @Get('news/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.news.manageGet(id);
  }

  @Get('news/:id/versions/:n')
  version(@Param('id', ParseUUIDPipe) id: string, @Param('n') n: string) {
    return this.news.version(id, Number(n));
  }

  @Patch('news/:id')
  async update(@Param('id', ParseUUIDPipe) id: string, @Body() body: PostPatch) {
    await this.news.update(id, body);
    return this.news.manageGet(id);
  }

  @Post('news/:id/submit')
  @HttpCode(200)
  async submit(@Param('id', ParseUUIDPipe) id: string) {
    await this.news.submit(id);
    return this.news.manageGet(id);
  }

  @Post('news/:id/approve')
  @HttpCode(200)
  async approve(@Param('id', ParseUUIDPipe) id: string, @Body() body: NoteBody) {
    await this.news.approve(id, body.note);
    return this.news.manageGet(id);
  }

  @Post('news/:id/return')
  @HttpCode(200)
  async returnForFix(@Param('id', ParseUUIDPipe) id: string, @Body() body: RequiredNoteBody) {
    await this.news.returnForFix(id, body.note);
    return this.news.manageGet(id);
  }

  @Post('news/:id/publish')
  @HttpCode(200)
  async publish(@Param('id', ParseUUIDPipe) id: string, @Body() body: PublishBody) {
    await this.news.publish(id, body);
    return this.news.manageGet(id);
  }

  @Post('news/:id/unpublish')
  @HttpCode(200)
  async unpublish(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody) {
    await this.news.unpublish(id, body.reason);
    return this.news.manageGet(id);
  }

  @Post('news/:id/archive')
  @HttpCode(200)
  async archive(@Param('id', ParseUUIDPipe) id: string) {
    await this.news.archive(id);
    return this.news.manageGet(id);
  }

  @Post('news/:id/restore')
  @HttpCode(200)
  async restore(@Param('id', ParseUUIDPipe) id: string) {
    await this.news.restore(id);
    return this.news.manageGet(id);
  }

  @Post('news/:id/delete')
  @HttpCode(200)
  async remove(@Param('id', ParseUUIDPipe) id: string, @Body() body: ReasonBody) {
    await this.news.softDelete(id, body.reason);
    return { id, status: 'deleted' };
  }
}

/** Participants: events visible to this university (own, shared and public ones) and registration. */
@ApiTags('events')
@Public()
@TenantScoped({ membership: 'any' })
@Controller('v1')
export class EventsController {
  constructor(
    private readonly events: EventsService,
    private readonly certificates: CertificatesService,
    private readonly forum: ForumService,
    private readonly sessions: SessionsService,
    private readonly calls: CallsService,
  ) {}

  @Get('events')
  list(@Query() q: EventsQuery) {
    return this.events.list(q);
  }

  @Get('events/:id')
  detail(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.detail(id);
  }

  @Post('events/:id/registrations')
  register(@Param('id', ParseUUIDPipe) id: string, @Body() body: RegisterBody) {
    return this.events.register(id, body.answers, body.basket ?? {});
  }

  /** What this basket would cost: group, workshops, the day's extras, companions, code (EVT-10/11). */
  @Post('events/:id/quote')
  @HttpCode(200)
  quote(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.events.quote(id, body);
  }

  /** My entry badge for this conference, mine and my companions' (EVT-12). */
  @Get('events/:id/badge')
  badge(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.badge(id);
  }

  /** The programme of the conference: the sessions of each day (EVT-15). */
  @Get('events/:id/program')
  program(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.program(id);
  }

  // ── EVT-16: the calls of the conference ──────────────────────────────────

  /** Sponsorship, a booth, a workshop proposal, a seat on the review committee. */
  @Get('events/:id/calls')
  eventCalls(@Param('id', ParseUUIDPipe) id: string) {
    return this.calls.publicCalls(id);
  }

  @Post('calls/:callId/applications')
  apply(@Param('callId', ParseUUIDPipe) callId: string, @Body() body: Record<string, unknown>) {
    return this.calls.apply(callId, body);
  }

  @Get('me/applications')
  myApplications() {
    return this.calls.mine();
  }

  @Post('applications/:id/cancel')
  @HttpCode(200)
  cancelApplication(@Param('id', ParseUUIDPipe) id: string) {
    return this.calls.cancel(id);
  }

  // ── EVT-14: the conference forum ─────────────────────────────────────────

  @Get('events/:id/forum/topics')
  forumTopics(@Param('id', ParseUUIDPipe) id: string, @Query('query') query?: string, @Query('category') category?: string, @Query('mine') mine?: string) {
    return this.forum.topics(id, { query, category, mine: mine === '1' });
  }

  @Post('events/:id/forum/topics')
  createTopic(@Param('id', ParseUUIDPipe) id: string, @Body() body: TopicBody) {
    return this.forum.createTopic(id, body);
  }

  @Get('forum/topics/:topicId')
  forumTopic(@Param('topicId', ParseUUIDPipe) topicId: string) {
    return this.forum.topic(topicId);
  }

  @Delete('forum/topics/:topicId')
  deleteTopic(@Param('topicId', ParseUUIDPipe) topicId: string) {
    return this.forum.removeTopic(topicId);
  }

  @Post('forum/topics/:topicId/posts')
  forumReply(@Param('topicId', ParseUUIDPipe) topicId: string, @Body() body: ForumPostBody) {
    return this.forum.reply(topicId, body);
  }

  @Patch('forum/posts/:postId')
  editPost(@Param('postId', ParseUUIDPipe) postId: string, @Body() body: ForumPostBody) {
    return this.forum.editPost(postId, { body: body.body });
  }

  @Delete('forum/posts/:postId')
  deletePost(@Param('postId', ParseUUIDPipe) postId: string) {
    return this.forum.removePost(postId);
  }

  @Post('forum/posts/:postId/like')
  @HttpCode(200)
  likePost(@Param('postId', ParseUUIDPipe) postId: string) {
    return this.forum.like(postId);
  }

  @Post('forum/posts/:postId/answer')
  @HttpCode(200)
  answerPost(@Param('postId', ParseUUIDPipe) postId: string, @Body() body: AnswerBody) {
    return this.forum.markAnswer(postId, body.isAnswer);
  }

  @Post('forum/topics/:topicId/report')
  @HttpCode(200)
  reportTopic(@Param('topicId', ParseUUIDPipe) topicId: string, @Body() body: ReportBody) {
    return this.forum.report({ topicId }, body);
  }

  @Post('forum/posts/:postId/report')
  @HttpCode(200)
  reportPost(@Param('postId', ParseUUIDPipe) postId: string, @Body() body: ReportBody) {
    return this.forum.report({ postId }, body);
  }

  /** EVT-13: my certificates, and one of them laid out for printing. */
  @Get('me/certificates')
  myCertificates() {
    return this.certificates.mine();
  }

  @Get('me/certificates/:code')
  myCertificate(@Param('code') code: string) {
    return this.certificates.render(code);
  }

  /** Public: is this tracking code a real certificate? */
  @Public()
  @Get('certificates/verify/:code')
  verifyCertificate(@Param('code') code: string) {
    return this.certificates.verify(code);
  }

  @Get('me/event-registrations')
  mine() {
    return this.events.mine();
  }

  @Post('me/event-registrations/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.cancel(id);
  }
}

/** Organisers (event.manage in the organiser unit's scope). */
@ApiTags('events')
@ApiBearerAuth()
@TenantScoped()
@Controller('v1/admin')
export class EventsAdminController {
  constructor(
    private readonly events: EventsService,
    private readonly certificates: CertificatesService,
    private readonly forum: ForumService,
    private readonly sessions: SessionsService,
    private readonly calls: CallsService,
  ) {}

  @Get('events')
  list() {
    return this.events.manageList();
  }

  @Get('event-paper-calls')
  pendingCalls() {
    return this.events.pendingCalls();
  }

  @Post('events/:id/paper-call')
  @HttpCode(200)
  decideCall(@Param('id', ParseUUIDPipe) id: string, @Body() body: CallDecisionBody) {
    return this.events.decideCall(id, body.approve, body.note);
  }

  @Post('events/:id/paper-call/resubmit')
  @HttpCode(200)
  resubmitCall(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.resubmitCall(id);
  }

  @Get('event-partner-tenants')
  partners() {
    return this.events.partnerTenants();
  }

  @Post('events')
  create(@Body() body: EventBody) {
    return this.events.create(body);
  }

  @Get('events/:id')
  get(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.manageGet(id);
  }

  @Patch('events/:id')
  update(@Param('id', ParseUUIDPipe) id: string, @Body() body: EventPatch) {
    return this.events.update(id, body);
  }

  @Post('events/:id/status')
  @HttpCode(200)
  status(@Param('id', ParseUUIDPipe) id: string, @Body() body: EventStatusBody) {
    return this.events.setStatus(id, body.status, body.reason);
  }

  @Get('events/:id/registrations')
  registrations(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.registrations(id);
  }

  @Get('events/:id/registrations.csv')
  async export(@Param('id', ParseUUIDPipe) id: string, @Res() res: Response) {
    const { filename, body } = await this.events.exportCsv(id);
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.send(body);
  }

  @Post('event-registrations/:id/decide')
  @HttpCode(200)
  decide(@Param('id', ParseUUIDPipe) id: string, @Body() body: DecideBody) {
    return this.events.decide(id, body.approve);
  }

  // ── EVT-10: days, registration groups and discount codes ──────────────────

  @Get('events/:id/days')
  days(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.days(id);
  }

  @Post('events/:id/days')
  @HttpCode(200)
  saveDays(@Param('id', ParseUUIDPipe) id: string, @Body() body: DaysBody) {
    return this.events.saveDays(id, body.days);
  }

  @Get('events/:id/tickets')
  tickets(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.tickets(id);
  }

  @Post('events/:id/tickets')
  createTicket(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.events.saveTicket(id, body);
  }

  @Patch('events/:id/tickets/:ticketId')
  updateTicket(@Param('id', ParseUUIDPipe) id: string, @Param('ticketId', ParseUUIDPipe) ticketId: string, @Body() body: Record<string, unknown>) {
    return this.events.saveTicket(id, body, ticketId);
  }

  @Delete('events/:id/tickets/:ticketId')
  deleteTicket(@Param('id', ParseUUIDPipe) id: string, @Param('ticketId', ParseUUIDPipe) ticketId: string) {
    return this.events.removeTicket(id, ticketId);
  }

  @Get('events/:id/discounts')
  discounts(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.discounts(id);
  }

  @Post('events/:id/discounts')
  createDiscount(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.events.saveDiscount(id, body);
  }

  @Patch('events/:id/discounts/:discountId')
  updateDiscount(@Param('id', ParseUUIDPipe) id: string, @Param('discountId', ParseUUIDPipe) discountId: string, @Body() body: Record<string, unknown>) {
    return this.events.saveDiscount(id, body, discountId);
  }

  @Delete('events/:id/discounts/:discountId')
  disableDiscount(@Param('id', ParseUUIDPipe) id: string, @Param('discountId', ParseUUIDPipe) discountId: string) {
    return this.events.removeDiscount(id, discountId);
  }

  @Get('events/:id/workshops')
  workshops(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.workshops(id);
  }

  @Post('events/:id/workshops')
  createWorkshop(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.events.saveWorkshop(id, body);
  }

  @Patch('events/:id/workshops/:workshopId')
  updateWorkshop(@Param('id', ParseUUIDPipe) id: string, @Param('workshopId', ParseUUIDPipe) workshopId: string, @Body() body: Record<string, unknown>) {
    return this.events.saveWorkshop(id, body, workshopId);
  }

  @Delete('events/:id/workshops/:workshopId')
  deleteWorkshop(@Param('id', ParseUUIDPipe) id: string, @Param('workshopId', ParseUUIDPipe) workshopId: string) {
    return this.events.removeWorkshop(id, workshopId);
  }

  @Get('events/:id/addons')
  addons(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.addons(id);
  }

  @Post('events/:id/addons')
  createAddon(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.events.saveAddon(id, body);
  }

  @Patch('events/:id/addons/:addonId')
  updateAddon(@Param('id', ParseUUIDPipe) id: string, @Param('addonId', ParseUUIDPipe) addonId: string, @Body() body: Record<string, unknown>) {
    return this.events.saveAddon(id, body, addonId);
  }

  @Delete('events/:id/addons/:addonId')
  deleteAddon(@Param('id', ParseUUIDPipe) id: string, @Param('addonId', ParseUUIDPipe) addonId: string) {
    return this.events.removeAddon(id, addonId);
  }

  /** Who this badge belongs to and what they may be given (EVT-12). */
  @Post('events/:id/scan')
  @HttpCode(200)
  scan(@Param('id', ParseUUIDPipe) id: string, @Body() body: ScanBody) {
    return this.events.scan(id, body.code);
  }

  @Post('events/:id/checkin')
  @HttpCode(200)
  checkin(@Param('id', ParseUUIDPipe) id: string, @Body() body: CheckinBody) {
    return this.events.checkin(id, body);
  }

  @Get('events/:id/checkins')
  checkins(@Param('id', ParseUUIDPipe) id: string, @Query('limit') limit?: string) {
    return this.events.checkinLog(id, Number(limit) || 50);
  }

  @Delete('event-checkins/:id')
  removeCheckin(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.removeCheckin(id);
  }

  /** Every badge of the event, for printing before the doors open. */
  @Get('events/:id/badges')
  badges(@Param('id', ParseUUIDPipe) id: string) {
    return this.events.badges(id);
  }

  // ── EVT-16: the calls of the conference and what people sent in ──────────

  @Get('events/:id/calls')
  callForms(@Param('id', ParseUUIDPipe) id: string) {
    return this.calls.calls(id);
  }

  @Post('events/:id/calls')
  createCall(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.calls.saveCall(id, body);
  }

  @Patch('events/:id/calls/:callId')
  updateCall(@Param('id', ParseUUIDPipe) id: string, @Param('callId', ParseUUIDPipe) callId: string, @Body() body: Record<string, unknown>) {
    return this.calls.saveCall(id, body, callId);
  }

  @Delete('events/:id/calls/:callId')
  removeCall(@Param('id', ParseUUIDPipe) id: string, @Param('callId', ParseUUIDPipe) callId: string) {
    return this.calls.removeCall(id, callId);
  }

  @Get('events/:id/applications')
  applications(@Param('id', ParseUUIDPipe) id: string, @Query() q: ApplicationsQuery) {
    return this.calls.applications(id, q);
  }

  @Post('applications/:id/decision')
  @HttpCode(200)
  decideApplication(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.calls.decide(id, body);
  }

  // ── EVT-15: the programme ────────────────────────────────────────────────

  @Get('events/:id/sessions')
  sessionList(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.list(id);
  }

  @Get('events/:id/accepted-papers')
  acceptedPapers(@Param('id', ParseUUIDPipe) id: string) {
    return this.sessions.acceptedPapers(id);
  }

  @Post('events/:id/sessions')
  createSession(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.sessions.saveSession(id, body);
  }

  @Patch('events/:id/sessions/:sessionId')
  updateSession(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.sessions.saveSession(id, body, sessionId);
  }

  @Delete('events/:id/sessions/:sessionId')
  removeSession(@Param('id', ParseUUIDPipe) id: string, @Param('sessionId', ParseUUIDPipe) sessionId: string) {
    return this.sessions.removeSession(id, sessionId);
  }

  @Post('sessions/:sessionId/items')
  createSessionItem(@Param('sessionId', ParseUUIDPipe) sessionId: string, @Body() body: Record<string, unknown>) {
    return this.sessions.saveItem(sessionId, body);
  }

  @Patch('sessions/:sessionId/items/:itemId')
  updateSessionItem(
    @Param('sessionId', ParseUUIDPipe) sessionId: string,
    @Param('itemId', ParseUUIDPipe) itemId: string,
    @Body() body: Record<string, unknown>,
  ) {
    return this.sessions.saveItem(sessionId, body, itemId);
  }

  @Delete('sessions/:sessionId/items/:itemId')
  removeSessionItem(@Param('sessionId', ParseUUIDPipe) sessionId: string, @Param('itemId', ParseUUIDPipe) itemId: string) {
    return this.sessions.removeItem(sessionId, itemId);
  }

  // ── EVT-14: moderating the forum ─────────────────────────────────────────

  @Get('events/:id/forum')
  forumSummary(@Param('id', ParseUUIDPipe) id: string) {
    return this.forum.summary(id);
  }

  @Get('events/:id/forum/reports')
  forumReports(@Param('id', ParseUUIDPipe) id: string, @Query('status') status?: string) {
    return this.forum.reports(id, status ?? 'open');
  }

  @Post('forum/reports/:reportId')
  @HttpCode(200)
  handleForumReport(@Param('reportId', ParseUUIDPipe) reportId: string, @Body() body: ReportActionBody) {
    return this.forum.handleReport(reportId, body.action);
  }

  @Patch('forum/topics/:topicId')
  moderateTopic(@Param('topicId', ParseUUIDPipe) topicId: string, @Body() body: ModerateTopicBody) {
    return this.forum.moderateTopic(topicId, body);
  }

  @Patch('forum/posts/:postId/hidden')
  hideForumPost(@Param('postId', ParseUUIDPipe) postId: string, @Body() body: HiddenBody) {
    return this.forum.hidePost(postId, body.hidden);
  }

  // ── EVT-13: certificate templates and issuing ────────────────────────────

  @Get('events/:id/certificate-templates')
  certificateTemplates(@Param('id', ParseUUIDPipe) id: string) {
    return this.certificates.templates(id);
  }

  @Post('events/:id/certificate-templates')
  createCertificateTemplate(@Param('id', ParseUUIDPipe) id: string, @Body() body: Record<string, unknown>) {
    return this.certificates.saveTemplate(id, body);
  }

  @Patch('events/:id/certificate-templates/:templateId')
  updateCertificateTemplate(@Param('id', ParseUUIDPipe) id: string, @Param('templateId', ParseUUIDPipe) templateId: string, @Body() body: Record<string, unknown>) {
    return this.certificates.saveTemplate(id, body, templateId);
  }

  @Delete('events/:id/certificate-templates/:templateId')
  deleteCertificateTemplate(@Param('id', ParseUUIDPipe) id: string, @Param('templateId', ParseUUIDPipe) templateId: string) {
    return this.certificates.removeTemplate(id, templateId);
  }

  @Post('events/:id/certificates/preview')
  @HttpCode(200)
  previewCertificates(@Param('id', ParseUUIDPipe) id: string, @Body() body: CertificateIssueBody) {
    return this.certificates.preview(id, body);
  }

  @Post('events/:id/certificates/issue')
  @HttpCode(200)
  issueCertificates(@Param('id', ParseUUIDPipe) id: string, @Body() body: CertificateIssueBody) {
    return this.certificates.issue(id, body);
  }

  @Get('events/:id/certificates')
  certificates_(@Param('id', ParseUUIDPipe) id: string, @Query('kind') kind?: string) {
    return this.certificates.list(id, kind);
  }

  @Delete('certificates/:id')
  revokeCertificate(@Param('id', ParseUUIDPipe) id: string, @Query('reason') reason?: string) {
    return this.certificates.revoke(id, reason);
  }

  @Post('event-registrations/:id/attendance')
  @HttpCode(200)
  attendance(@Param('id', ParseUUIDPipe) id: string, @Body() body: AttendanceBody) {
    return this.events.attendance(id, body.attended);
  }
}
