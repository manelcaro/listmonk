import { Suspense, lazy, useState } from 'react';
import { Field, Tabs } from '../../ui.jsx';
import { useSession } from '../session.jsx';
import { Area, Num, PASSWORD_HELP, Section, Select, Switch, Text, lines } from './common.jsx';

export function GeneralTab({ ctx }) {
  const { config } = useSession();
  const langs = config?.langs || [];
  return (
    <>
      <Section title="General">
        <Text ctx={ctx} path="app.site_name" label="Site name" maxLength={300} required />
        <Text
          ctx={ctx}
          path="app.root_url"
          label="Root URL"
          type="url"
          pattern="https?://.*"
          maxLength={300}
          required
          placeholder="https://listmonk.yoursite.com"
          help="Public URL of the installation (no trailing slash)."
        />
        <Text
          ctx={ctx}
          path="app.logo_url"
          label="Logo URL"
          type="url"
          pattern="https?://.*"
          maxLength={300}
          placeholder="https://listmonk.yoursite.com/logo.png"
          help="(Optional) full URL to the static logo to be displayed on user-facing views such as the unsubscription page."
        />
        <Text
          ctx={ctx}
          path="app.favicon_url"
          label="Favicon URL"
          type="url"
          pattern="https?://.*"
          maxLength={300}
          placeholder="https://listmonk.yoursite.com/favicon.png"
          help="(Optional) full URL to the static favicon to be displayed on user-facing views such as the unsubscription page."
        />
        <Select
          ctx={ctx}
          path="app.lang"
          label="Language"
          options={langs.map((l) => [l.code, l.name])}
          help={<a href="https://listmonk.app/docs/i18n/#additional-language-packs" target="_blank" rel="noopener noreferrer">More language packs</a>}
        />
      </Section>

      <Section title="E-mail">
        <Area
          ctx={ctx}
          path="app.from_email"
          label="'From' emails"
          rows={4}
          placeholder="Listmonk <noreply@listmonk.yoursite.com>"
          help="One address per line. At least one is required. The first is the default for campaigns and system emails and cannot contain template expressions."
        />
        <Text
          ctx={ctx}
          path="app.notify_emails"
          label="Admin notification e-mails"
          placeholder="you@yoursite.com, other@yoursite.com"
          help="Comma-separated list of e-mail addresses to which admin notifications such as import updates, campaign completion, failure, etc. should be sent."
        />
      </Section>

      <Section title="Subscriptions">
        <Switch
          ctx={ctx}
          path="app.enable_public_subscription_page"
          label="Enable public subscription page"
          help="Show a public subscription page with all the public lists for people to subscribe."
        />
        <Switch ctx={ctx} path="app.enable_public_subscription_api" label="Enable public subscription API" />
        <Switch
          ctx={ctx}
          path="app.send_optin_confirmation"
          label="Send opt-in confirmation"
          help="Send an opt-in confirmation e-mail when subscribers sign up via the public form or when they are added by the admin."
        />
        <Switch
          ctx={ctx}
          path="app.show_optin_page"
          label="Ask for double opt-in confirmation"
          help="Ask subscribers to confirm once they land on the double opt-in page instead of confirming automatically."
        />
      </Section>

      <Section title="Archive">
        <Switch
          ctx={ctx}
          path="app.enable_public_archive"
          label="Enable public mailing list archive"
          help="Publish campaigns on which archiving is enabled on the public website."
        />
        <Switch
          ctx={ctx}
          path="app.enable_public_archive_rss_content"
          label="Show full content in RSS feed"
          help="Show full e-mail content in the RSS feed. If disabled, only the title and link elements are shown."
        />
      </Section>

      <Section>
        <Switch ctx={ctx} path="app.check_updates" label="Check for updates" help="Periodically check for new app releases and notify." />
      </Section>
    </>
  );
}

export function PerformanceTab({ ctx }) {
  const sliding = Boolean(ctx.form['app.message_sliding_window']);
  const cache = Boolean(ctx.form['app.cache_slow_queries']);
  return (
    <>
      <Section title="Performance">
        <Num
          ctx={ctx}
          path="app.concurrency"
          label="Concurrency"
          min={1}
          max={10000}
          placeholder="5"
          help="Maximum concurrent workers (threads) that will attempt to send messages simultaneously."
        />
        <Num
          ctx={ctx}
          path="app.message_rate"
          label="Message rate"
          min={1}
          max={100000}
          placeholder="5"
          help="Maximum number of messages to be sent out per second per worker in a second. If concurrency = 10 and message_rate = 10, then up to 10x10=100 messages may be pushed out every second. This, along with concurrency, should be tweaked to keep the net messages going out per second under the target message servers rate limits if any."
        />
        <Num
          ctx={ctx}
          path="app.batch_size"
          label="Batch size"
          min={1}
          max={100000}
          placeholder="1000"
          help="The number of subscribers to pull from the database in a single iteration. Each iteration pulls subscribers from the database, sends messages to them, and then moves on to the next iteration to pull the next batch. This should ideally be higher than the maximum achievable throughput (concurrency * message_rate)."
        />
        <Num
          ctx={ctx}
          path="app.max_send_errors"
          label="Maximum error threshold"
          min={0}
          max={100000}
          placeholder="1999"
          help="The number of errors (eg: SMTP timeouts while e-mailing) a running campaign should tolerate before it is paused for manual investigation or intervention. Set to 0 to never pause."
        />
      </Section>

      <Section title="Enable sliding window limit">
        <Switch
          ctx={ctx}
          path="app.message_sliding_window"
          label="Enable"
          help="Limit the total number of messages that are sent out in a given period. On reaching this limit, messages are held from being sent until the time window clears."
        />
        <Num
          ctx={ctx}
          path="app.message_sliding_window_rate"
          label="Max. messages"
          min={1}
          max={10000000}
          placeholder="25"
          disabled={!sliding}
          help="Maximum number of messages to send within the window duration."
        />
        <Text
          ctx={ctx}
          path="app.message_sliding_window_duration"
          label="Duration"
          placeholder="1h"
          maxLength={10}
          disabled={!sliding}
          help="Duration of the sliding window period (m for minute, h for hour)."
        />
      </Section>

      <Section title="Cache slow database queries">
        <Switch
          ctx={ctx}
          path="app.cache_slow_queries"
          label="Enable"
          help="Only enable this on large databases that have slowed down significantly. Caches list subscriber counts, dashboard statistics, etc."
        />
        <Text
          ctx={ctx}
          path="app.cache_slow_queries_interval"
          label="Cron interval"
          placeholder="0 3 * * *"
          disabled={!cache}
          help={<a href="https://listmonk.app/docs/maintenance/performance/" target="_blank" rel="noopener noreferrer">Learn more</a>}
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
      <Section title="Privacy">
        <Switch
          ctx={ctx}
          path="privacy.disable_tracking"
          label="Disable tracking"
          help="Completely disable view and click tracking from campaigns."
        />
        <Switch
          ctx={ctx}
          path="privacy.individual_tracking"
          label="Individual subscriber tracking"
          disabled={Boolean(ctx.form['privacy.disable_tracking'])}
          help="Track subscriber-level campaign views and clicks. When disabled, view and click tracking continue without being linked to individual subscribers."
        />
        <Switch
          ctx={ctx}
          path="privacy.record_optin_ip"
          label="Record opt-in IP address"
          help="Record IP address of double opt-ins in subscriber attributes."
        />
        <Switch
          ctx={ctx}
          path="privacy.unsubscribe_header"
          label="Include `List-Unsubscribe` header"
          help="Include unsubscription headers that allow e-mail clients to allow users to unsubscribe in a single click."
        />
      </Section>

      <Section title="Permissions">
        <Switch
          ctx={ctx}
          path="privacy.allow_blocklist"
          label="Allow blocklisting"
          help="Allow subscribers to unsubscribe from all mailing lists and mark themselves as blocklisted?"
        />
        <Switch
          ctx={ctx}
          path="privacy.allow_preferences"
          label="Allow preference changes"
          help="Allow subscribers to change preferences such as their names and multiple list subscriptions."
        />
        <Switch
          ctx={ctx}
          path="privacy.allow_export"
          label="Allow exporting"
          help="Allow subscribers to export data collected on them?"
        />
        <Switch
          ctx={ctx}
          path="privacy.allow_wipe"
          label="Allow wiping"
          help="Allow subscribers to delete themselves, including their subscriptions and all other data from the database. Campaign views and link clicks are also removed, while views and click counts remain (with no subscriber associated to them) so that stats and analytics are not affected."
        />
      </Section>

      <Section title="Domain blocklist">
        <Tabs
          tabs={[
            { id: 'block', label: `Domain blocklist (${count('privacy.domain_blocklist')})` },
            { id: 'allow', label: `Domain allowlist (${count('privacy.domain_allowlist')})` },
          ]}
          active={sub}
          onChange={setSub}
        />
        {sub === 'block' ? (
          <Area
            ctx={ctx}
            path="privacy.domain_blocklist"
            label="Blocked domains"
            rows={8}
            help="E-mail addresses with these domains are disallowed from subscribing. Enter one domain per line, eg: example.com"
          />
        ) : (
          <Area
            ctx={ctx}
            path="privacy.domain_allowlist"
            label="Allowed domains"
            rows={8}
            help="Only e-mail addresses with these domains are allowed to subscribe. Enter one domain per line, eg: example.com, *.example.com"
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
      <Section title="Permitted file extensions">
        <Text ctx={ctx} path="upload.extensions" label="Extensions" placeholder="jpg, png, gif" help="Comma-separated list." />
      </Section>

      <Section title="Maximum file size (KB)">
        <Num
          ctx={ctx}
          path="upload.max_file_size"
          label="Size in KB"
          min={1}
          step={1}
          required
          help="Maximum size of each uploaded file. 1 KB = 1024 bytes."
        />
      </Section>

      <Section title="Provider">
        <Select ctx={ctx} path="upload.provider" label="Provider" options={[['filesystem', 'filesystem'], ['s3', 's3']]} />
      </Section>

      {provider === 'filesystem' ? (
        <Section title="Filesystem">
          <Text
            ctx={ctx}
            path={['upload.filesystem', 'upload_path']}
            label="Upload path"
            maxLength={200}
            placeholder="/home/listmonk/uploads"
            required
            help="Path to the directory where media will be uploaded."
          />
          <Text
            ctx={ctx}
            path={['upload.filesystem', 'upload_uri']}
            label="Upload URI"
            maxLength={200}
            placeholder="/uploads"
            pattern="^\/(.+?)"
            required
            help="Upload URI that is visible to the outside world. The media uploaded to upload_path will be publicly accessible under {root_url}, for instance, https://listmonk.yoursite.com/uploads."
          />
        </Section>
      ) : null}

      {provider === 's3' ? (
        <Section title="S3">
          <Field label="Region">
            <input maxLength={200} placeholder="ap-south-1" value={s3.aws_default_region || ''} onChange={(e) => setS3('aws_default_region', e.target.value)} />
          </Field>
          <Text ctx={ctx} path={['upload.s3', 'aws_access_key_id']} label="AWS access key" maxLength={200} />
          <Text ctx={ctx} path={['upload.s3', 'aws_secret_access_key']} label="AWS access secret" type="password" maxLength={200} help={PASSWORD_HELP} />
          <Select ctx={ctx} path={['upload.s3', 'bucket_type']} label="Bucket type" options={[['private', 'Private'], ['public', 'Public']]} />
          <Field label="Bucket">
            <input maxLength={200} value={s3.bucket || ''} onChange={(e) => setS3('bucket', e.target.value)} />
          </Field>
          <Text
            ctx={ctx}
            path={['upload.s3', 'bucket_path']}
            label="Bucket path"
            maxLength={200}
            placeholder="/"
            help="Path inside the bucket to upload files. Default is /"
          />
          <Text
            ctx={ctx}
            path={['upload.s3', 'expiry']}
            label="Upload expiry"
            maxLength={10}
            placeholder="14d"
            help="(Optional) Specify expiry for the generated presigned URL. Only applicable for private buckets (s, m, h, d for seconds, minutes, hours, days)."
          />
          <Text
            ctx={ctx}
            path={['upload.s3', 'url']}
            label="S3 backend URL"
            type="url"
            pattern="https?://.*"
            maxLength={200}
            placeholder="https://s3.$region.amazonaws.com"
            required
            help="Only change if using a custom S3-compatible backend like Minio."
          />
          <Text
            ctx={ctx}
            path={['upload.s3', 'public_url']}
            label="Custom public URL or path (optional)"
            maxLength={200}
            pattern="(https?://.*|/.+)"
            placeholder="https://files.yourdomain.com"
            help="Custom URL (https://cdn.example.com) to use for image links, or a path starting with / (e.g., /uploads) to proxy files through listmonk."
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
      <Tabs tabs={[{ id: 'admin', label: 'Admin' }, { id: 'public', label: 'Public' }]} active={sub} onChange={setSub} />
      <p className="muted">
        {sub === 'admin' ? 'Custom CSS to apply to the admin UI.' : 'Custom CSS and JavaScript to apply to the public pages.'}
      </p>
      <Suspense fallback={<p className="muted">Loading the code editor.</p>}>
        <Section title="Custom CSS">
          <CodeEditor
            language="css"
            aria-label="Custom CSS"
            value={ctx.form[`${prefix}.custom_css`]}
            onChange={(v) => ctx.set(`${prefix}.custom_css`, v)}
          />
        </Section>
        <Section title="Custom JavaScript">
          <CodeEditor
            language="javascript"
            aria-label="Custom JavaScript"
            value={ctx.form[`${prefix}.custom_js`]}
            onChange={(v) => ctx.set(`${prefix}.custom_js`, v)}
          />
        </Section>
      </Suspense>
    </>
  );
}
