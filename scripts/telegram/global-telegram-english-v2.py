#!/usr/bin/env python3
"""GLOBAL Testnet release notes and learning bot; no financial or wallet actions."""
import argparse
import datetime as dt
import fcntl
import html
import json
import logging
import os
import re
import sqlite3
import time
import urllib.error
import urllib.request
import uuid
from pathlib import Path

SITE = 'https://globaldroptrade.online'
VAULT = '0x1177e8725b8f233f5dab6d60c0393dC49938eaf7'.lower()
FOOTER = '\n\n<i>BNB Testnet only • No monetary value or guaranteed payouts.</i>\n\n#GLOBAL #Testnet\nhttps://globaldroptrade.online/global-member-center/'
TOKEN_RE = re.compile(r'^\d{5,16}:[A-Za-z0-9_-]{20,100}$')
CHAT_RE = re.compile(r'^(?:@[A-Za-z][A-Za-z0-9_]{4,31}|-100\d{5,18})$')
LOG = logging.getLogger('global-telegram')

GUIDES = [
 ("guide", "Member Center", "Explore the testnet dashboard, wallet connection guide and transaction verification tools. Use a dedicated test wallet on BNB Testnet (97); test tokens have no monetary value.", "#MemberGuide #BlockchainEducation"),
 ("security", "Wallet Security", "Never disclose your recovery phrase, private key or bot token. Before signing, verify the selected network, recipient, amount and transaction details.", "#WalletSecurity #DigitalSafety"),
 ("guide", "Blockchain Verification", "A submitted transaction hash does not establish settlement. Verify the receipt status, destination and network in the testnet explorer.", "#BlockchainEducation #TransactionVerification"),
 ("market", "Market Intelligence", "Observed product prices and reference exchange rates support market research. They do not establish company sales, earnings or profitability.", "#MarketResearch #DigitalCommerce"),
 ("security", "Testnet Boundaries", "Use only a dedicated test wallet and BNB Testnet (97). Never send real Tether to this test environment.", "#TestnetSafety #WalletSecurity"),
 ("guide", "Account History", "Review confirmed records and their transaction hashes. Local history exports contain only loaded records and are not audited financial statements.", "#AccountHistory #Transparency"),
 ("market", "Treasury and Records", "Wallet balances, recorded claims and settlement liquidity are distinct. A simulated reserve is not evidence of real backing.", "#AccountingEducation #Transparency"),
]

class SafeError(Exception):
    pass

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):
        return None

OPENER = urllib.request.build_opener(NoRedirect())

def json_request(url, data=None, headers=None, timeout=12):
    try:
        req = urllib.request.Request(url, data=data, headers=headers or {'Accept':'application/json'})
        with OPENER.open(req, timeout=timeout) as response:
            raw = response.read(2_000_001)
            if len(raw) > 2_000_000:
                raise SafeError('Response too large')
            value = json.loads(raw)
            if not isinstance(value, dict):
                raise SafeError('Invalid response')
            return value
    except urllib.error.HTTPError as error:
        raise SafeError(f'HTTP {error.code}') from None
    except (OSError, ValueError, UnicodeError) as error:
        raise SafeError(f'Network or JSON error ({type(error).__name__})') from None

class Telegram:
    def __init__(self, token):
        if not TOKEN_RE.fullmatch(token):
            raise SafeError('Invalid BotFather token format')
        self.base = 'https://api.telegram.org/bot' + token + '/'
    def call(self, method, values=None, timeout=12):
        body = json.dumps(values or {}, ensure_ascii=False).encode()
        d = json_request(self.base+method, body, {'Content-Type':'application/json'}, timeout)
        if d.get('ok') is not True:
            raise SafeError('Telegram rejected '+method)
        return d.get('result')
    def photo(self, chat, picture, caption, keyboard):
        image = picture.read_bytes()
        if len(image)>5_000_000:
            raise SafeError('Photo too large')
        boundary = 'Global'+uuid.uuid4().hex
        fields = {'chat_id':str(chat),'caption':caption,'parse_mode':'HTML','reply_markup':json.dumps(keyboard,ensure_ascii=False)}
        chunks = []
        for k,v in fields.items():
            chunks += [f'--{boundary}\r\nContent-Disposition: form-data; name="{k}"\r\n\r\n{v}\r\n'.encode()]
        chunks += [f'--{boundary}\r\nContent-Disposition: form-data; name="photo"; filename="global.png"\r\nContent-Type: image/png\r\n\r\n'.encode(),image,f'\r\n--{boundary}--\r\n'.encode()]
        d = json_request(self.base+'sendPhoto', b''.join(chunks), {'Content-Type':'multipart/form-data; boundary='+boundary}, 25)
        if d.get('ok') is not True:
            raise SafeError('Telegram rejected sendPhoto')
        return d.get('result')


def preflight(api, channel):
    if not CHAT_RE.fullmatch(channel):
        raise SafeError('Use a channel @username or -100 channel ID')
    me = api.call('getMe')
    chat = api.call('getChat', {'chat_id':channel})
    if not isinstance(me,dict) or not me.get('is_bot') or not isinstance(me.get('id'),int):
        raise SafeError('Bot identity not verified')
    if not isinstance(chat,dict) or chat.get('type') != 'channel' or not isinstance(chat.get('id'),int):
        raise SafeError('Target must be a Telegram channel')
    perm = api.call('getChatMember', {'chat_id':chat['id'],'user_id':me['id']})
    if not isinstance(perm,dict) or not (perm.get('status')=='creator' or (perm.get('status')=='administrator' and perm.get('can_post_messages') is True)):
        raise SafeError('Add the bot as a channel administrator with Post Messages permission')
    info = api.call('getWebhookInfo')
    if not isinstance(info,dict) or info.get('url'):
        raise SafeError('This bot already has a webhook; use a new dedicated bot')
    return me, chat


def keyboard(channel=''):
    rows = [[{'text':'Member Center · Testnet','url':SITE+'/global-member-center/'}],
            [{'text':'Dashboard','url':SITE+'/#dashboard'}],
            [{'text':'Market research','url':SITE+'/#dashboard/market'}],
            [{'text':'System status','url':SITE+'/api/automation/status'}]]
    if channel.startswith('@') and CHAT_RE.fullmatch(channel):
        rows.append([{'text':'Official updates channel','url':'https://t.me/'+channel[1:]}])
    return {'inline_keyboard':rows}


def guide_post(index):
    art,title,en,tags = GUIDES[index % len(GUIDES)]
    return art, f'<b>GLOBAL  /  {html.escape(title.upper())}</b>\n\n{html.escape(en)}\n\n{html.escape(tags)}'+FOOTER


def valid_utc(value, now):
    if not isinstance(value,str) or not re.fullmatch(r'\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?Z',value):
        return False
    try:
        t=dt.datetime.fromisoformat(value.replace('Z','+00:00'))
        return -5 <= (now-t).total_seconds() <= 180
    except ValueError:
        return False


def format_status(h,a,now=None):
    now=now or dt.datetime.now(dt.timezone.utc)
    h=h if isinstance(h,dict) else {}
    a=a if isinstance(a,dict) else {}
    contracts=h.get('contracts',[])
    if not isinstance(contracts,list):contracts=[]
    ok=(h.get('status')=='ok' and h.get('chainId')==97 and h.get('activeContractVersion')==10 and h.get('configured') is True
        and any(isinstance(c,dict) and c.get('version')==10 and str(c.get('vault','')).lower()==VAULT for c in contracts)
        and valid_utc(h.get('verifiedAt'),now))
    running=(ok and h.get('keeperActive') is True and a.get('chainId')==97 and str(a.get('vaultAddress','')).lower()==VAULT
             and a.get('status')=='running' and a.get('fresh') is True and a.get('schedulerActive') is True and a.get('serviceFailed') is False
             and valid_utc(a.get('checkedAt'),now))
    s='Verified testnet API responding' if ok else 'Not independently confirmed in this check'
    k='Recent worker heartbeat observed' if running else 'Worker status not confirmed'
    w='Public financial operations reported disabled' if ok and h.get('financialWrites') is False else 'Financial access not confirmed; no readiness claim'
    return ('<b>GLOBAL  /  SYSTEM STATUS</b>\n\n'
            +now.strftime('%Y-%m-%d %H:%M UTC')+'\n'
            +'◈ Network: BNB Testnet (97)\n◈ API: '+s+'\n◈ Automation: '+k+'\n◈ Access: '+w
            +'\n\nWorker activity is not proof of earned income, settlement or reserves.'+FOOTER)


_status_cache=(0,'')

def current_status():
    global _status_cache
    if time.monotonic()-_status_cache[0]<60 and _status_cache[1]:
        return _status_cache[1]
    values=[]
    for path in ('/api/health','/api/automation/status'):
        try: values.append(json_request(SITE+path,timeout=10))
        except SafeError: values.append(None)
    text=format_status(*values)
    _status_cache=(time.monotonic(),text)
    return text


class State:
    def __init__(self,path):
        self.db=sqlite3.connect(path)
        self.db.execute('CREATE TABLE IF NOT EXISTS sent (slot TEXT PRIMARY KEY, created TEXT NOT NULL)')
        self.db.execute('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)')
        self.db.commit()
    def claim(self,slot):
        # Reserve before network transmission: a crash cannot repost the same slot.
        try:
            with self.db:
                self.db.execute('INSERT INTO sent VALUES (?,?)',(slot,dt.datetime.now(dt.timezone.utc).isoformat()))
            return True
        except sqlite3.IntegrityError:
            return False
    def get(self,key,default):
        row=self.db.execute('SELECT value FROM meta WHERE key=?',(key,)).fetchone()
        return row[0] if row else default
    def put(self,key,value):
        with self.db:
            self.db.execute('INSERT OR REPLACE INTO meta VALUES (?,?)',(key,str(value)))


def schedule_slot(now):
    # UTC, bounded catch-up window: no flood after downtime.
    # Existing scheduled channel posts run through 14 December 2026.
    if now.date() < dt.date(2026, 12, 15): return None
    for hour,kind in ((8,'guide'),(18,'status')):
        start=now.replace(hour=hour,minute=0,second=0,microsecond=0)
        if 0 <= (now-start).total_seconds() < 1800:
            return now.date().isoformat()+'-'+kind,kind
    return None


def publish(api,channel_id,channel,assets,state,slot,art,caption):
    if not state.claim(str(channel_id)+':'+slot):return False
    try:
        result=api.photo(channel_id,assets/(art+'.png'),caption,keyboard(channel))
        LOG.info('Channel post sent: %s (%s)',slot, isinstance(result,dict) and 'message_id' in result)
        return True
    except SafeError as e:
        # Ambiguous errors deliberately not retried automatically: no duplicate posts.
        LOG.warning('Channel slot %s skipped after delivery attempt: %s',slot,e)
        return False


def reply_text(command):
    if command=='/status':return current_status()
    if command=='/security':return guide_post(1)[1]
    if command=='/guide':return guide_post(0)[1]
    return ('<b>GLOBAL  /  TESTNET MEMBER CENTER</b>\n\n'
            'Official member guidance, blockchain education and verified system updates.\n'
            '/status — current testnet status\n/guide — member guide\n/security — wallet safety\n/channel — channel links\n/help — commands\n\n'
            'Never send passwords, recovery phrases, wallet keys or money to this bot.'+FOOTER)


_recent_replies={}
_last_reply=0.0

def handle_update(api, update, channel):
    global _last_reply
    msg=update.get('message')
    if not isinstance(msg,dict):return
    chat=msg.get('chat',{}); sender=msg.get('from',{})
    if chat.get('type')!='private' or sender.get('is_bot') is True or not isinstance(chat.get('id'),int):return
    stamp=msg.get('date')
    if not isinstance(stamp,int) or not -5 <= time.time()-stamp <= 600:return
    text=msg.get('text')
    if not isinstance(text,str) or not text.startswith('/'):return
    command=text.split()[0].split('@')[0].lower()
    if command not in ('/start','/help','/status','/guide','/security','/channel'):return
    # Bound reply traffic and memory, even when a public bot is being spammed.
    now=time.monotonic()
    for key,when in list(_recent_replies.items()):
        if now-when>60:_recent_replies.pop(key,None)
    if now-_last_reply<0.7 or now-_recent_replies.get(chat['id'],-1e9)<4 or len(_recent_replies)>=1000:return
    _recent_replies[chat['id']]=now;_last_reply=now
    # User-initiated replies only. No mass DMs, contact imports or wallet requests.
    api.call('sendMessage',{'chat_id':chat['id'],'text':reply_text(command),'parse_mode':'HTML','reply_markup':keyboard(channel),'link_preview_options':{'is_disabled':True}})


def read_credentials(directory):
    if not directory:raise SafeError('Missing service credential directory')
    p=Path(directory)
    token=(p/'token').read_text().strip();channel=(p/'channel').read_text().strip()
    return Telegram(token),channel


def run(api,channel,assets,state_dir,identity):
    me,chat=preflight(api,channel)
    if identity!={'bot_id':me['id'],'channel_id':chat['id']}:
        raise SafeError('Bot or channel identity changed; review configuration')
    LOG.info('Bot @%s verified; channel type and post permission confirmed',me.get('username','bot'))
    state_dir.mkdir(mode=0o700,parents=True,exist_ok=True)
    lock=open(state_dir/'run.lock','a')
    fcntl.flock(lock,fcntl.LOCK_EX|fcntl.LOCK_NB)
    state=State(state_dir/'state.sqlite3')
    cid=chat['id']
    try:
        api.call('setMyCommands',{'scope':{'type':'all_private_chats'},'commands':[{'command':c,'description':d} for c,d in [('start','Open the testnet guide'),('status','Check public testnet status'),('guide','Member guide'),('security','Wallet safety'),('channel','Channel and website links'),('help','Commands')]]})
    except SafeError as error:LOG.warning('Command menu setup: %s',error)
    intro=('<b>GLOBAL  /  ENGINEERING NOTES</b>\n\nWelcome to our testnet updates and learning channel.\n'
           'Explore the Member Center for product guidance and blockchain education.\n\n'
           'We share verified system status, product updates and safety guides. No investment solicitation or guaranteed returns.'+FOOTER)
    publish(api,cid,channel,assets,state,'welcome','welcome',intro)
    offset=int(state.get('offset',0))
    fail=0
    while True:
        now=dt.datetime.now(dt.timezone.utc)
        due=schedule_slot(now)
        if due:
            slot,kind=due
            art,caption=guide_post(now.date().toordinal()) if kind=='guide' else ('status',None)
            # Avoid repeated status fetches after the slot was already handled.
            if not state.db.execute('SELECT 1 FROM sent WHERE slot=?',(str(cid)+':'+slot,)).fetchone():
                publish(api,cid,channel,assets,state,slot,art,caption or current_status())
        try:
            updates=api.call('getUpdates',{'offset':offset,'limit':30,'timeout':20,'allowed_updates':['message']},timeout=30)
            if not isinstance(updates,list):raise SafeError('Invalid update list')
            for update in updates:
                if not isinstance(update,dict) or not isinstance(update.get('update_id'),int):continue
                uid=update['update_id']
                if uid<offset:continue
                offset=uid+1;state.put('offset',offset)
                try:handle_update(api,update,channel)
                except SafeError as e:LOG.warning('Command reply unavailable: %s',e)
            fail=0
        except SafeError as e:
            fail+=1;LOG.warning('Polling unavailable: %s',e);time.sleep(min(60,2**min(fail,5)))


def main():
    parser=argparse.ArgumentParser();parser.add_argument('--check',action='store_true');parser.add_argument('--credentials-dir',default=os.getenv('CREDENTIALS_DIRECTORY'));parser.add_argument('--assets',type=Path,default=Path(__file__).parent/'assets');parser.add_argument('--state',type=Path,default=Path('/var/lib/global-telegram-v1'));args=parser.parse_args()
    logging.basicConfig(level=logging.INFO,format='%(levelname)s %(message)s')
    try:
        api,channel=read_credentials(args.credentials_dir)
        if args.check:
            me,chat=preflight(api,channel)
            identity={'bot_id':me['id'],'channel_id':chat['id']}
            fd=os.open(Path(args.credentials_dir)/'identity',os.O_WRONLY|os.O_CREAT|os.O_EXCL,0o600)
            with os.fdopen(fd,'w') as f:json.dump(identity,f)
            print('TELEGRAM_CHANNEL_ACCESS_VERIFIED @'+str(me.get('username','bot')))
            return
        identity=json.loads((Path(args.credentials_dir)/'identity').read_text())
        run(api,channel,args.assets,args.state,identity)
    except (SafeError,OSError,ValueError,TypeError) as e:
        # Never output request URL, credentials, update contents or traceback.
        LOG.error('%s',str(e) if isinstance(e,SafeError) else type(e).__name__)
        raise SystemExit(1)

if __name__=='__main__':main()
