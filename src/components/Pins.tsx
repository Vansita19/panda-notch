import {useEffect,useLayoutEffect,useRef,useState,type DragEvent,type FormEvent,type KeyboardEvent,type MouseEvent} from 'react';
import {ArrowUpRight,Bookmark,Check,Cloud,CodeXml,Compass,Dribbble,FileText,Figma,Github,Globe,Instagram,Layers,Link,Linkedin,Mail,NotebookPen,Paperclip,Plus,Slack,Sparkles,Trash2,Triangle,Twitter,Youtube} from 'lucide-react';
import {Button} from '../arc/button/button';
import {Input} from '../arc/input/input';
import {host,native} from '../bridge';
import {normalizePinURL,pinLinkLabel} from '../model.mjs';
import {pinIcon} from '../pin-icon.mjs';
import './pins-compact.css';

type LinkPin = {id:string;kind:'link';title:string;url:string;created:number};
type FilePin = {id:string;kind:'file';title:string;fileName:string;size:number;created:number};
type Pin = LinkPin | FilePin;
type PinAction = {type:'addPins';pins:Pin[]} | {type:'deletePin';id:string};
type Props = {
  pins: Pin[];
  dispatch: (action: PinAction) => void;
  notify: (message: string, undo?: () => void) => void;
};
type PinContext = {pin: Pin; trigger: HTMLButtonElement; x: number; y: number};

const icons = {
  file: FileText, linkedin: Linkedin, twitter: Twitter, github: Github, figma: Figma,
  youtube: Youtube, instagram: Instagram, dribbble: Dribbble, notion: NotebookPen,
  slack: Slack, chat: Sparkles, drive: Cloud, mail: Mail, vercel: Triangle,
  globe: Globe, bookmark: Bookmark, compass: Compass, layers: Layers, code: CodeXml, link: Link,
};

const copyFeedbackMs = 1350;
const maximumPins = 200;

export function Pins({pins,dispatch,notify}: Props) {
  const [adding,setAdding] = useState(false);
  const [title,setTitle] = useState('');
  const [url,setURL] = useState('');
  const [error,setError] = useState('');
  const [copied,setCopied] = useState<{id:string;sequence:number}|null>(null);
  const [context,setContext] = useState<PinContext|null>(null);
  const view = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const addLink = useRef<HTMLButtonElement>(null);
  const restoreAddFocus = useRef(false);
  const copyTimer = useRef<ReturnType<typeof setTimeout>|null>(null);
  const copySequence = useRef(0);

  useEffect(() => {
    function recordCopy(event: Event) {
      const id = (event as CustomEvent<{id:string}>).detail?.id;
      if (typeof id === 'string') markCopied(id);
    }
    window.addEventListener('panda:pin-copied',recordCopy);
    return () => {
      window.removeEventListener('panda:pin-copied',recordCopy);
      if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    };
  },[]);

  useLayoutEffect(() => {
    if (!context) return;
    menu.current?.querySelector('button')?.focus({preventScroll:true});
    const dismiss = () => setContext(null);
    function dismissOutside(event: PointerEvent) {
      if (event.target instanceof Node && !menu.current?.contains(event.target)) dismiss();
    }
    document.addEventListener('pointerdown',dismissOutside);
    window.addEventListener('resize',dismiss);
    window.addEventListener('blur',dismiss);
    return () => {
      document.removeEventListener('pointerdown',dismissOutside);
      window.removeEventListener('resize',dismiss);
      window.removeEventListener('blur',dismiss);
    };
  },[context]);

  useLayoutEffect(() => {
    if (!adding && restoreAddFocus.current) {
      restoreAddFocus.current = false;
      addLink.current?.focus();
    }
  },[adding]);

  function markCopied(id: string) {
    if (!view.current) return;
    if (copyTimer.current !== null) clearTimeout(copyTimer.current);
    setCopied({id,sequence:++copySequence.current});
    copyTimer.current = setTimeout(() => {
      setCopied(null);
      copyTimer.current = null;
    },copyFeedbackMs);
  }

  function closeForm() {
    restoreAddFocus.current = true;
    setAdding(false);
    setError('');
  }

  function save(event: FormEvent) {
    event.preventDefault();
    try {
      const clean = normalizePinURL(url);
      if (clean.length > 4000) throw Error('This link is too long.');
      dispatch({type:'addPins',pins:[{
        id:crypto.randomUUID(),kind:'link',title:title.trim()||pinLinkLabel(clean),url:clean,created:Date.now(),
      }]});
      setTitle('');
      setURL('');
      closeForm();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this link.');
    }
  }

  async function copy(pin: Pin) {
    if (native) {
      host('copyPin',{id:pin.id});
      return;
    }
    if (pin.kind === 'file') {
      notify('Copy pinned files from the Panda Mac app.');
      return;
    }
    try {
      await navigator.clipboard.writeText(pin.url);
      markCopied(pin.id);
    } catch {
      notify('Could not copy. Please try again.');
    }
  }

  function open(pin: Pin) {
    if (native) host('openPin',{id:pin.id});
    else if (pin.kind === 'file' || pin.url.startsWith('file:')) notify('Open local files from the Panda Mac app.');
    else window.open(pin.url,'_blank','noopener,noreferrer');
  }

  function beginLinkDrag(event: DragEvent, pin: Pin) {
    if (pin.kind !== 'link') return;
    event.dataTransfer.setData('text/uri-list',pin.url);
    event.dataTransfer.setData('text/plain',pin.url);
  }

  function showContext(event: MouseEvent<HTMLElement> | KeyboardEvent<HTMLElement>, pin: Pin) {
    event.preventDefault();
    event.stopPropagation();
    const trigger = (event.target as Element).closest<HTMLButtonElement>('button')
      ?? event.currentTarget.querySelector<HTMLButtonElement>('.pin-copy');
    const panel = view.current?.getBoundingClientRect();
    if (!trigger || !panel) return;
    const anchor = trigger.getBoundingClientRect();
    const mouse = 'clientX' in event && !!(event.clientX || event.clientY);
    const left = mouse ? event.clientX : anchor.left + 8;
    const top = mouse ? event.clientY : anchor.top + 8;
    setContext({pin,trigger,
      x:Math.max(0,Math.min(left-panel.left,panel.width-146)),
      y:Math.max(0,Math.min(top-panel.top,panel.height-38)),
    });
  }

  function remove({pin,trigger}: PinContext) {
    const card = trigger.parentElement;
    const neighbour = card?.nextElementSibling ?? card?.previousElementSibling;
    const nextButton = neighbour?.querySelector<HTMLButtonElement>('.pin-copy');
    if (nextButton) nextButton.focus({preventScroll:true});
    else addLink.current?.focus({preventScroll:true});
    dispatch({type:'deletePin',id:pin.id});
    setContext(null);
    notify('Pin removed',() => dispatch({type:'addPins',pins:[pin]}));
  }

  const copiedPin = copied && pins.find(pin => pin.id === copied.id);

  return <section className="pins-view" aria-label="Saved links and files" ref={view}>
    {pins.length > 0 ? <div className="pins-list" onScroll={() => {if (context) setContext(null);}}>
      {pins.map(pin => {
        const name = pinIcon(pin) as keyof typeof icons;
        const Icon = icons[name];
        const feedback = copied?.id === pin.id ? copied.sequence : null;
        return <article key={pin.id} className="pin-card" data-icon={name} data-copied={feedback !== null}
          onContextMenu={event => showContext(event,pin)}
          onKeyDown={event => {
            if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) showContext(event,pin);
          }}>
          <button type="button" className="pin-copy" aria-label={`Copy ${pin.title}`} aria-keyshortcuts="Shift+F10 ContextMenu"
            title={`Copy ${pin.title}`}
            draggable={pin.kind === 'link'} onDragStart={event => beginLinkDrag(event,pin)}
            onPointerDown={event => {
              if (pin.kind === 'file' && native && event.button === 0) host('preparePinDrag',{id:pin.id});
            }}
            onClick={() => void copy(pin)}>
            {feedback !== null && <span key={feedback} className="pin-copy-glow" aria-hidden="true"/>}
            <span className="pin-card-icon" aria-hidden="true">
              {feedback !== null ? <Check size={17} strokeWidth={1.8}/> : <Icon size={17} strokeWidth={1.75}/>}
            </span>
            <span className="pin-card-title">{pin.title}</span>
          </button>
          <button type="button" className="pin-open" aria-label={`Open ${pin.title}`}
            title={name === 'file' ? 'Open file' : 'Open link'} onClick={() => open(pin)}>
            <ArrowUpRight size={15} strokeWidth={1.65} aria-hidden="true"/>
          </button>
        </article>;
      })}
    </div> : !adding && <p className="pins-empty">No saved links or files.</p>}
    {adding && <form className="pin-form" onSubmit={save}>
      <Input label="Name (optional)" aria-label="Pin name" placeholder="Name (optional)" value={title}
        maxLength={120} onChange={event => setTitle(event.target.value)}/>
      <Input label="Link" autoFocus aria-label="Link URL" placeholder="Paste a link or file path…" value={url}
        maxLength={4000} onChange={event => {setURL(event.target.value);setError('');}}/>
      {error && <span role="alert">{error}</span>}
      <div>
        <Button variant="ghost" size="sm" type="button" onClick={closeForm}>Cancel</Button>
        <Button variant="secondary" size="sm" type="submit" disabled={!url.trim()}>Save link</Button>
      </div>
    </form>}
    <div className="pins-footer">
      <Button variant="ghost" size="sm" disabled={pins.length >= maximumPins}
        onClick={() => native ? host('addPinFiles') : notify('Add files in the Panda Mac app.')}>
        <Paperclip size={13}/> Add file
      </Button>
      <Button ref={addLink} variant="secondary" size="sm" disabled={adding || pins.length >= maximumPins}
        onClick={() => setAdding(true)}><Plus size={13}/> Add link</Button>
    </div>
    <span className="sr-only" role="status">{copiedPin && <span key={copied?.sequence}>{copiedPin.title} copied.</span>}</span>
    {context &&
      <div ref={menu} className="pin-context-menu" role="menu" aria-label={context.pin.title}
        style={{left:context.x,top:context.y}} onPointerDown={event => event.stopPropagation()}
        onContextMenu={event => event.preventDefault()}
        onKeyDown={event => {
          if (event.key !== 'Escape' && event.key !== 'Tab') return;
          event.preventDefault();
          event.stopPropagation();
          context.trigger.focus({preventScroll:true});
          setContext(null);
        }}>
        <button type="button" role="menuitem" onClick={() => remove(context)}>
          <Trash2 size={13} aria-hidden="true"/> Delete pin
        </button>
      </div>}
  </section>;
}
