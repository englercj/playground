import {useState} from 'preact/hooks';
import {Github} from 'lucide-preact';
import {Modal} from './ui';

export function Unclaimed({open}:{open:()=>void}){
    return <button class="byline" onClick={open}>Unclaimed</button>;
}

export function ClaimDialog({title,close,confirm,busy,error}:{
    title?:string|null;close:()=>void;confirm:()=>void;busy:boolean;error:string;
}){
    return <Modal title="Claim playground" close={close}>
        <p>Claim “{title||'Untitled playground'}” to become its owner at this link.</p>
        {error&&<p role="alert">{error}</p>}
        <div class="actions">
            <button onClick={close}>Cancel</button>
            <button class="primary" disabled={busy} onClick={confirm}>Claim playground</button>
        </div>
    </Modal>;
}

const prompts:Record<string,string>={
    library:'Access your saved playgrounds.',
    Claim:'Sign in to claim this playground.',
    Save:'Sign in to save your playground.',
    Fork:'Sign in to create your own copy.',
    Uploads:'Sign in to upload files.',
    account:'Save your work and access it on any device.',
};

export function SignInDialog({intent,close,start}:{intent:string;close:()=>void;start:()=>Promise<void>}){
    const [pending,setPending]=useState(false);
    const [error,setError]=useState('');
    async function connect(){
        if(pending)return;
        setPending(true);setError('');
        try{await start();}
        catch(err){setError(err instanceof Error?err.message:'Sign-in failed. Please try again.');}
        finally{setPending(false);}
    }
    return <Modal title="Sign in to Pixi Playground" className="sign-in" close={close}>
        <p>{prompts[intent]}</p>
        <button class="provider" disabled={pending} onClick={connect}>
            <Github size={19} aria-hidden="true"/>{pending?'Connecting…':'Continue with GitHub'}
        </button>
        {error&&<p role="alert">{error}</p>}
        <p class="login-notice">By continuing, you agree to our <a href="/terms" target="_blank" rel="noopener">Terms of Service</a> and <a href="/privacy" target="_blank" rel="noopener">Privacy Policy</a>.</p>
    </Modal>;
}
