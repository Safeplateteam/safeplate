"""SafePlate weekly backup. Runs every Monday on GitHub Actions (and on demand).

Exports customer data and owner data as two SEPARATE zip files of CSV sheets and emails them to the
team inbox (safeplateindia.team@gmail.com), so a copy lives outside the database.
Search Gmail for "SafePlate backup" to find them. Secrets: SCRAPER_KEY, BREVO_SMTP_LOGIN, BREVO_SMTP_KEY.
"""
import csv, datetime as dt, io, json, os, smtplib, ssl, sys, urllib.request, zipfile
from email.message import EmailMessage
from email.utils import formataddr

API = os.environ.get('SUPABASE_URL', 'https://agcvwaauvtofnvymwhsc.supabase.co') + '/rest/v1/rpc/'
ANON = os.environ.get('SUPABASE_KEY', 'sb_publishable_9_qjvc3ekBBo98OI85vfxw_0vyztTZu')
KEY = os.environ.get('SCRAPER_KEY', '')
LOGIN, PASSWORD = os.environ.get('BREVO_SMTP_LOGIN', ''), os.environ.get('BREVO_SMTP_KEY', '')
HOST, PORT = os.environ.get('SMTP_HOST', 'smtp-relay.brevo.com'), int(os.environ.get('SMTP_PORT', '587'))
TEAM = os.environ.get('MAIL_FROM', 'safeplateindia.team@gmail.com')
TO = os.environ.get('BACKUP_TO', TEAM)

ABOUT = {
    'customers': 'Students and residents: accounts, reviews, visit requests, review reports, photos and PGs they added, "Did this help?" answers.',
    'owners': 'PG owners: verification requests, replies to reviews, listing changes (rent, free beds, photos), verified listings.',
}


def rpc(fn, args):
    req = urllib.request.Request(API + fn, data=json.dumps(args).encode(), method='POST',
                                 headers={'apikey': ANON, 'Content-Type': 'application/json'})
    with urllib.request.urlopen(req, timeout=60) as r:
        return json.loads(r.read().decode())


def to_zip(sheets, day):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, 'w', zipfile.ZIP_DEFLATED) as z:
        for name, rows in sheets.items():
            out = io.StringIO()
            cols = list(dict.fromkeys(k for r in rows for k in r)) or ['(empty)']
            w = csv.DictWriter(out, fieldnames=cols, extrasaction='ignore')
            w.writeheader()
            for r in rows:
                w.writerow({k: ('' if v is None else v) for k, v in r.items()})
            z.writestr(f'{name}.csv', '\ufeff' + out.getvalue())   # BOM: opens cleanly in Excel
    return buf.getvalue()


def main():
    if not (KEY and LOGIN and PASSWORD):
        print('::error::Backup needs SCRAPER_KEY, BREVO_SMTP_LOGIN and BREVO_SMTP_KEY secrets.'); return 1
    data = rpc('backup_export', {'k': KEY})
    day = dt.datetime.now(dt.timezone(dt.timedelta(hours=5, minutes=30))).strftime('%Y-%m-%d')
    msg = EmailMessage()
    msg['From'] = formataddr(('SafePlate', TEAM)); msg['To'] = TO
    msg['Subject'] = f'SafePlate backup {day} (customers + owners)'
    lines = [f'Weekly SafePlate backup, {day}.', '', 'Two separate files are attached:', '']
    for group in ('customers', 'owners'):
        counts = ', '.join(f'{k.replace("_", " ")}: {len(v)}' for k, v in data[group].items())
        lines += [f'• safeplate-{group}-{day}.zip  ({ABOUT[group]})', f'  {counts}', '']
    lines += ['Each zip holds one CSV sheet per kind of data (opens in Excel / Google Sheets).',
              'Live data stays in the Supabase project "safeplate". Rent-receipt photos are never included.',
              'This email contains phone numbers and emails: keep it in this inbox, do not forward.']
    msg.set_content('\n'.join(lines))
    for group in ('customers', 'owners'):   # attachments after the text
        msg.add_attachment(to_zip(data[group], day), maintype='application', subtype='zip', filename=f'safeplate-{group}-{day}.zip')
    with smtplib.SMTP(HOST, PORT, timeout=60) as s:
        if os.environ.get('SMTP_STARTTLS', '1') != '0':
            s.starttls(context=ssl.create_default_context())
        s.login(LOGIN, PASSWORD); s.send_message(msg)
    print('Backup emailed:', {g: {k: len(v) for k, v in data[g].items()} for g in data})
    return 0


if __name__ == '__main__':
    sys.exit(main())
