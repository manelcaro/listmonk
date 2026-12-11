import { Suspense, lazy, useState } from 'react';
import { t, tc } from '../../i18n.js';
import { Field, Tabs } from '../../ui.jsx';
import { useSession } from '../session.jsx';
import { Area, Num, PASSWORD_HELP, Section, Select, Switch, Text, lines } from './common.jsx';

export function GeneralTab({ ctx }) {
  const { config } = useSession();
  const langs = config?.langs || [];
  return (
    <>
      <Section title={t('globals.terms.general')}>
        <Text ctx={ctx} path="app.site_name" label={t('settings.general.siteName')} maxLength={300} required />
        <Text
          ctx={ctx}
          path="app.root_url"
          label={t('settings.general.rootURL')}
          type="url"
          pattern="https?://.*"
          maxLength={300}
          required
          placeholder="https://listmonk.yoursite.com"
          help={t('settings.general.rootURLHelp')}
        />
        <Text
          ctx={ctx}
          path="app.logo_url"
          label={t('settings.general.logoURL')}
          type="url"
          pattern="https?://.*"
          maxLength={300}
          placeholder="https://listmonk.yoursite.com/logo.png"
          help={t('settings.general.logoURLHelp')}
        />
        <Text
          ctx={ctx}
          path="app.favicon_url"
          label={t('settings.general.faviconURL')}
          type="url"
          pattern="https?://.*"
          maxLength={300}
          placeholder="https://listmonk.yoursite.com/favicon.png"
          help={t('settings.general.faviconURLHelp')}
        />
        <Select
          ctx={ctx}
          path="app.lang"
          label={t('globals.fields.language')}
          options={langs.map((l) => [l.code, l.name])}
          help={<a href="https://listmonk.app/docs/i18n/#additional-language-packs" target="_blank" rel="noopener noreferrer">{t('settings.general.moreLanguagePacks')}</a>}
        />
      </Section>

      <Section title={t('globals.fields.email')}>
        <Area
          ctx={ctx}
          path="app.from_email"
          label={t('settings.general.fromEmail')}
          rows={4}
          placeholder="Listmonk <noreply@listmonk.yoursite.com>"
          help={t('settings.general.fromEmailHelp')}
        />
        <Text
          ctx={ctx}
          path="app.notify_emails"
          label={t('settings.general.adminNotifEmails')}
          placeholder="you@yoursite.com, other@yoursite.com"
          help={t('settings.general.adminNotifEmailsHelp')}
        />
      </Section>

      <Section title={t('settings.events.title')}>
        <Switch ctx={ctx} path="events.webhook_enabled" label={t('settings.events.enabled')} help={t('settings.events.enabledHelp')} />
        <Text
          ctx={ctx}
          path="events.webhook_url"
          label={t('settings.events.url')}
          type="url"
          pattern="https?://.*"
          maxLength={300}
          placeholder="https://example.com/hooks/listmonk"
          help={t('settings.events.urlHelp')}
        />
      </Section>

      <Section title={tc('globals.terms.subscriptions', 2)}>
        <Switch
          ctx={ctx}
          path="app.enable_public_subscription_page"
          label={t('settings.general.enablePublicSubPage')}
          help={t('settings.general.enablePublicSubPageHelp')}
        />
        <Switch ctx={ctx} path="app.enable_public_subscription_api" label={t('settings.general.enablePublicSubAPI')} />
        <Switch
          ctx={ctx}
          path="app.send_optin_confirmation"
          label={t('subscribers.sendOptinConfirm')}
          help={t('settings.general.sendOptinConfirmHelp')}
        />
        <Switch
          ctx={ctx}
          path="app.show_optin_page"
          label={t('settings.general.showOptinPage')}
          help={t('settings.general.showOptinPageHelp')}
        />
      </Section>

      <Section title={t('globals.terms.archive')}>
        <Switch
          ctx={ctx}
          path="app.enable_public_archive"
          label={t('settings.general.enablePublicArchive')}
          help={t('settings.general.enablePublicArchiveHelp')}
        />
        <Switch
          ctx={ctx}
          path="app.enable_public_archive_rss_content"
          label={t('settings.general.enablePublicArchiveRSSContent')}
          help={t('settings.general.enablePublicArchiveRSSContentHelp')}
        />
      </Section>

      <Section>
        <Switch ctx={ctx} path="app.check_updates" label={t('settings.general.checkUpdates')} help={t('settings.general.checkUpdatesHelp')} />
      </Section>
    </>
  );
}

export function PerformanceTab({ ctx }) {
  const sliding = Boolean(ctx.form['app.message_sliding_window']);
  const cache = Boolean(ctx.form['app.cache_slow_queries']);
  return (
    <>
      <Section title={t('globals.terms.performance')}>
        <Num
          ctx={ctx}
          path="app.concurrency"
          label={t('globals.fields.concurrency')}
          min={1}
          max={10000}
          placeholder="5"
          help={t('settings.performance.concurrencyHelp')}
        />
        <Num
          ctx={ctx}
          path="app.message_rate"
          label={t('settings.performance.messageRate')}
          min={1}
          max={100000}
          placeholder="5"
          help={t('settings.performance.messageRateHelp')}
        />
        <Num
          ctx={ctx}
          path="app.batch_size"
          label={t('globals.fields.batchSize')}
          min={1}
          max={100000}
          placeholder="1000"
          help={t('settings.performance.batchSizeHelp')}
        />
        <Num
          ctx={ctx}
          path="app.max_send_errors"
          label={t('settings.performance.maxErrThreshold')}
          min={0}
          max={100000}
          placeholder="1999"
          help={t('settings.performance.maxErrThresholdHelp')}
        />
      </Section>

      <Section title={t('settings.performance.slidingWindow')}>
        <Switch
          ctx={ctx}
          path="app.message_sliding_window"
          label={t('globals.buttons.enable')}
          help={t('settings.performance.slidingWindowHelp')}
        />
        <Num
          ctx={ctx}
          path="app.message_sliding_window_rate"
          label={t('settings.performance.slidingWindowRate')}
          min={1}
          max={10000000}
          placeholder="25"
          disabled={!sliding}
          help={t('settings.performance.slidingWindowRateHelp')}
        />
        <Text
          ctx={ctx}
          path="app.message_sliding_window_duration"
          label={t('globals.fields.duration')}
          placeholder="1h"
          maxLength={10}
          disabled={!sliding}
          help={t('settings.performance.slidingWindowDurationHelp')}
        />
      </Section>

      <Section title={t('settings.performance.cacheSlowQueries')}>
        <Switch
          ctx={ctx}
          path="app.cache_slow_queries"
          label={t('globals.buttons.enable')}
          help={t('settings.performance.cacheSlowQueriesHelp')}
        />
        <Text
          ctx={ctx}
          path="app.cache_slow_queries_interval"
          label={t('settings.maintenance.cron')}
          placeholder="0 3 * * *"
          disabled={!cache}
          help={<a href="https://listmonk.app/docs/maintenance/performance/" target="_blank" rel="noopener noreferrer">{t('globals.buttons.learnMore')}</a>}
        />
      </Section>
    </>
  );
}

export function PrivacyTab({ ctx }) {
  const [sub, setSub] = useState('block');
  const count = (key) => lines(ctx.form[key]).length;
  return (
    <>
      <Section title={t('globals.terms.privacy')}>
        <Switch
          ctx={ctx}
          path="privacy.disable_tracking"
          label={t('settings.privacy.disableTracking')}
          help={t('settings.privacy.disableTrackingHelp')}
        />
        <Switch
          ctx={ctx}
          path="privacy.individual_tracking"
          label={t('settings.privacy.individualSubTracking')}
          disabled={Boolean(ctx.form['privacy.disable_tracking'])}
          help={t('settings.privacy.individualSubTrackingHelp')}
        />
        <Switch
          ctx={ctx}
          path="privacy.record_optin_ip"
          label={t('settings.privacy.recordOptinIP')}
          help={t('settings.privacy.recordOptinIPHelp')}
        />
        <Switch
          ctx={ctx}
          path="privacy.unsubscribe_header"
          label={t('settings.privacy.listUnsubHeader')}
          help={t('settings.privacy.listUnsubHeaderHelp')}
        />
      </Section>

      <Section title={t('globals.terms.permissions')}>
        <Switch
          ctx={ctx}
          path="privacy.allow_blocklist"
          label={t('settings.privacy.allowBlocklist')}
          help={t('settings.privacy.allowBlocklistHelp')}
        />
        <Switch
          ctx={ctx}
          path="privacy.allow_preferences"
          label={t('settings.privacy.allowPrefs')}
          help={t('settings.privacy.allowPrefsHelp')}
        />
        <Switch
          ctx={ctx}
          path="privacy.allow_export"
          label={t('settings.privacy.allowExport')}
          help={t('settings.privacy.allowExportHelp')}
        />
        <Switch
          ctx={ctx}
          path="privacy.allow_wipe"
          label={t('settings.privacy.allowWipe')}
          help={t('settings.privacy.allowWipeHelp')}
        />
      </Section>

      <Section title={t('settings.privacy.domainBlocklist')}>
        <Tabs
          tabs={[
            { id: 'block', label: `${t('settings.privacy.domainBlocklist')} (${count('privacy.domain_blocklist')})` },
            { id: 'allow', label: `${t('settings.privacy.domainAllowlist')} (${count('privacy.domain_allowlist')})` },
          ]}
          active={sub}
          onChange={setSub}
        />
        {sub === 'block' ? (
          <Area
            ctx={ctx}
            path="privacy.domain_blocklist"
            label={t('settings.privacy.blockedDomains')}
            rows={8}
            help={t('settings.privacy.domainBlocklistHelp')}
          />
        ) : (
          <Area
            ctx={ctx}
            path="privacy.domain_allowlist"
            label={t('settings.privacy.allowedDomains')}
            rows={8}
            help={t('settings.privacy.domainAllowlistHelp')}
          />
        )}
      </Section>
    </>
  );
}

export function MediaTab({ ctx }) {
  const provider = ctx.form['upload.provider'];
  const s3 = ctx.form['upload.s3'] || {};

  // Keeps the S3 URL in sync with the region unless a custom (non-AWS) backend is set.
  function setS3(key, value) {
    ctx.set(['upload.s3', key], value);
    if (s3.url && !/amazonaws\.com/.test(s3.url)) return;
    const region = key === 'aws_default_region' ? value : s3.aws_default_region;
    ctx.set(['upload.s3', 'url'], `https://s3.${region}.amazonaws.com`);
  }

  return (
    <>
      <Section title={t('settings.media.upload.extensions')}>
        <Text ctx={ctx} path="upload.extensions" label={t('settings.media.extensions')} placeholder="jpg, png, gif" help={t('settings.media.extensionsHelp')} />
      </Section>

      <Section title={t('settings.media.upload.maxFileSize')}>
        <Num
          ctx={ctx}
          path="upload.max_file_size"
          label={t('settings.media.sizeKB')}
          min={1}
          step={1}
          required
          help={t('settings.media.upload.maxFileSizeHelp')}
        />
      </Section>

      <Section title={t('globals.fields.provider')}>
        <Select ctx={ctx} path="upload.provider" label={t('globals.fields.provider')} options={[['filesystem', 'filesystem'], ['s3', 's3']]} />
      </Section>

      {provider === 'filesystem' ? (
        <Section title={t('settings.media.filesystem')}>
          <Text
            ctx={ctx}
            path={['upload.filesystem', 'upload_path']}
            label={t('settings.media.upload.path')}
            maxLength={200}
            placeholder="/home/listmonk/uploads"
            required
            help={t('settings.media.upload.pathHelp')}
          />
          <Text
            ctx={ctx}
            path={['upload.filesystem', 'upload_uri']}
            label={t('settings.media.upload.uri')}
            maxLength={200}
            placeholder="/uploads"
            pattern="^\/(.+?)"
            required
            help={t('settings.media.upload.uriHelp')}
          />
        </Section>
      ) : null}

      {provider === 's3' ? (
        <Section title="S3">
          <Field label={t('globals.fields.region')}>
            <input maxLength={200} placeholder="ap-south-1" value={s3.aws_default_region || ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setS3('aws_default_region', e.target.value)} />
          </Field>
          <Text ctx={ctx} path={['upload.s3', 'aws_access_key_id']} label={t('settings.media.s3.key')} maxLength={200} />
          <Text ctx={ctx} path={['upload.s3', 'aws_secret_access_key']} label={t('settings.media.s3.secret')} type="password" maxLength={200} help={PASSWORD_HELP} />
          <Select ctx={ctx} path={['upload.s3', 'bucket_type']} label={t('settings.media.s3.bucketType')} options={[['private', t('globals.terms.private')], ['public', t('globals.terms.public')]]} />
          <Field label={t('settings.media.s3.bucket')}>
            <input maxLength={200} value={s3.bucket || ''} className="h-9 w-full rounded-md border border-input bg-background px-2 text-sm" onChange={(e) => setS3('bucket', e.target.value)} />
          </Field>
          <Text
            ctx={ctx}
            path={['upload.s3', 'bucket_path']}
            label={t('settings.media.s3.bucketPath')}
            maxLength={200}
            placeholder="/"
            help={t('settings.media.s3.bucketPathHelp')}
          />
          <Text
            ctx={ctx}
            path={['upload.s3', 'expiry']}
            label={t('settings.media.s3.uploadExpiry')}
            maxLength={10}
            placeholder="14d"
            help={t('settings.media.s3.uploadExpiryHelp')}
          />
          <Text
            ctx={ctx}
            path={['upload.s3', 'url']}
            label={t('settings.media.s3.url')}
            type="url"
            pattern="https?://.*"
            maxLength={200}
            placeholder="https://s3.$region.amazonaws.com"
            required
            help={t('settings.media.s3.urlHelp')}
          />
          <Text
            ctx={ctx}
            path={['upload.s3', 'public_url']}
            label={t('settings.media.s3.publicURL')}
            maxLength={200}
            pattern="(https?://.*|/.+)"
            placeholder="https://files.yourdomain.com"
            help={t('settings.media.s3.publicURLHelp')}
          />
        </Section>
      ) : null}
    </>
  );
}

// highlight.js loads with the appearance tab only.
const CodeEditor = lazy(() => import('../../CodeEditor.jsx').then((m) => ({ default: m.CodeEditor })));

export function AppearanceTab({ ctx }) {
  const [sub, setSub] = useState('admin');
  const prefix = `appearance.${sub}`;
  return (
    <>
      <Tabs tabs={[{ id: 'admin', label: t('globals.terms.admin') }, { id: 'public', label: t('globals.terms.public') }]} active={sub} onChange={setSub} />
      <p className="text-muted-foreground">
        {sub === 'admin' ? t('settings.appearance.adminHelp') : t('settings.appearance.publicHelp')}
      </p>
      {sub === 'public' ? (
        <Switch
          ctx={ctx}
          path="appearance.public.show_powered_by"
          label={t('settings.appearance.showPoweredBy')}
          help={t('settings.appearance.showPoweredByHelp')}
        />
      ) : null}
      <Suspense fallback={<p className="text-muted-foreground">{t('settings.appearance.loadingEditor')}</p>}>
        <Section title={t('settings.appearance.customCSS')}>
          <CodeEditor
            language="css"
            aria-label={t('settings.appearance.customCSS')}
            value={ctx.form[`${prefix}.custom_css`]}
            onChange={(v) => ctx.set(`${prefix}.custom_css`, v)}
          />
        </Section>
        <Section title={t('settings.appearance.customJS')}>
          <CodeEditor
            language="javascript"
            aria-label={t('settings.appearance.customJS')}
            value={ctx.form[`${prefix}.custom_js`]}
            onChange={(v) => ctx.set(`${prefix}.custom_js`, v)}
          />
        </Section>
      </Suspense>
    </>
  );
}
