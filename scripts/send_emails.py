"""SafePlate email sender. Runs every 10 minutes on GitHub Actions.

Takes queued emails from the database (private.outbox, filled automatically when an owner
registers or the team changes a request's status), sends them through Brevo SMTP, and reports back.
Needs GitHub secrets: SCRAPER_KEY (already used by the scraper), BREVO_SMTP_LOGIN, BREVO_SMTP_KEY.
"""
import json, os, smtplib, ssl, sys, urllib.request
from email.message import EmailMessage
from email.utils import formataddr

API = os.environ.get('SUPABASE_URL', 'https://agcvwaauvtofnvymwhsc.supabase.co') + '/rest/v1/rpc/'
ANON = os.environ.get('SUPABASE_KEY', 'sb_publishable_9_qjvc3ekBBo98OI85vfxw_0vyztTZu')
KEY = os.environ.get('SCRAPER_KEY', '')
LOGIN, PASSWORD = os.environ.get('BREVO_SMTP_LOGIN', ''), os.environ.get('BREVO_SMTP_KEY', '')
HOST, PORT = os.environ.get('SMTP_HOST', 'smtp-relay.brevo.com'), int(os.environ.get('SMTP_PORT', '587'))
FROM_EMAIL = os.environ.get('MAIL_FROM', 'safeplateindia.team@gmail.com')


def rpc(fn, args):
    req = urllib.request.Request(API + fn, data=json.dumps(args).encode(), method='POST',
                                 headers={'apikey': ANON, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=30) as r:
        body = r.read().decode()
        return json.loads(body) if body else None


def main():
    if not (KEY and LOGIN and PASSWORD):
        # not set up yet: leave the emails queued (nothing is lost) and don't fail every 10 minutes
        print('::notice::Email sending is not set up yet (add BREVO_SMTP_LOGIN and BREVO_SMTP_KEY secrets). Emails stay queued.')
        return 0
    batch = rpc('mailer_take', {'k': KEY, 'n': 30}) or []
    if not batch:
        if os.environ.get('CHECK_LOGIN') == '1':   # manual runs also prove the Brevo login works
            with smtplib.SMTP(HOST, PORT, timeout=30) as s:
                if os.environ.get('SMTP_STARTTLS', '1') != '0':
                    s.starttls(context=ssl.create_default_context())
                s.login(LOGIN, PASSWORD)
            print('Brevo login OK. No emails waiting.'); return 0
        print('No emails waiting.'); return 0
    sent, failed = [], {}
    with smtplib.SMTP(HOST, PORT, timeout=30) as s:
        if os.environ.get('SMTP_STARTTLS', '1') != '0':  # always on in production
            s.starttls(context=ssl.create_default_context())
        s.login(LOGIN, PASSWORD)
        for m in batch:
            msg = EmailMessage()
            msg['From'] = formataddr(('SafePlate', FROM_EMAIL))
            msg['To'] = m['to']
            msg['Reply-To'] = FROM_EMAIL
            msg['Subject'] = m['subject']
            msg.set_content(m['body'])
            try:
                s.send_message(msg); sent.append(m['id'])
            except Exception as e:  # one bad address must not stop the rest
                failed[str(m['id'])] = str(e)[:300]
    rpc('mailer_done', {'k': KEY, 'sent': sent, 'failed': failed})
    print(f'Sent {len(sent)} email(s), {len(failed)} failed.')
    return 1 if failed and not sent else 0


if __name__ == '__main__':
    sys.exit(main())
