import {useEffect, useState} from 'preact/hooks';
import {Header, SiteFooter} from './ui';

const inbox = 'abuse@pixiplayground.com';
const topics = ['Report a playground', 'Copyright', 'Privacy or account deletion', 'Legacy playground ownership', 'General support'] as const;
const reasons = ['Adult or sexually explicit content', 'Real-world graphic violence or cruelty', 'Copyright infringement', 'Harassment or private information', 'Malicious code or phishing', 'Illegal material or exploitation', 'Other Terms violation'];

function Terms() {
    return <>
        <p>Pixi Playground is a place to learn, experiment with graphics, and share runnable sketches. Chad Engler operates it from California, United States. These terms apply when you use the service.</p>
        <h2 id="forks">Your work and forks</h2>
        <p>You keep ownership of the code, art, and other material you create. When you save a playground, you give the operator permission to store, copy, run, display, and share it as needed to provide the service. Only include material you have permission to share this way.</p>
        <p>By saving your work here, you allow other people to copy it with Fork, edit their copy, and share it within Pixi Playground. Credit the source and keep author credits and license notices. The editor links a fork to its source in Project details while that source is available. A fork is an independent copy and can remain after you delete the original.</p>
        <p>For use outside Playground, follow the creator’s license or get permission where required. Third-party code and assets keep their own licenses. Importing a v1 sketch or claiming its link does not grant a new license to its contents. For a legacy sketch, check its original permissions before reusing it.</p>
        <h2>What you can share</h2>
        <p>Games, demos, tutorials, animation, and experiments are welcome. Use your own work, public-domain material, or material you have a license or other legal right to use. Follow attribution and license requirements for code, images, audio, and fonts.</p>
        <p>These rules apply to sketches, uploads, descriptions, previews, and material loaded from other sites. They also apply to unlisted links. Keep the following off Playground:</p>
        <ul>
            <li>Pornography, sexually explicit or adult content, and any sexual exploitation of children.</li>
            <li>Graphic depictions of real-world injury, death, gore, or animal cruelty.</li>
            <li>Unauthorized copies of copyrighted work or material that violates someone’s rights.</li>
            <li>Threats, targeted harassment, hateful abuse, or sharing someone’s private information without permission.</li>
            <li>Malware, phishing, credential theft, or code intended to harm visitors or disrupt the service.</li>
            <li>Illegal material or use of the service to facilitate illegal activity.</li>
        </ul>
        <h2>Reports and removal</h2>
        <p>Use <strong>Report playground</strong> in a saved sketch’s actions menu, or <a href="/contact?topic=report">report a link privately</a>. The operator may review reports, remove content, or restrict accounts for violations. If you believe a decision or a legacy ownership claim is mistaken, use the Contact page and include the playground link.</p>
    </>;
}

function Privacy() {
    return <>
        <p>Chad Engler operates Pixi Playground from California, United States. You can browse, run a sketch, and edit a guest draft without signing in.</p>
        <h2>On your device</h2>
        <p>The editor stores working drafts in your browser so you can return to them. Browser storage also remembers editor preferences and helps resume actions after GitHub sign-in. Clearing site data removes local drafts and preferences. Save a copy of work you want to keep first.</p>
        <h2>When you sign in and save</h2>
        <p>GitHub and Neon Auth handle sign-in and session information, including the profile and email information you authorize with GitHub. Playground uses an account identifier and display name to associate saved work with you, show your byline, check ownership, and enforce account limits.</p>
        <p>Saving sends source files, settings, title, description, tags, visibility, and an available preview image to the service. Uploading sends the files you choose. Public playgrounds can appear in Discover and creator galleries. <strong>Anyone with an unlisted link can open, inspect, and fork the sketch.</strong> Shared links and media URLs can be passed on. Keep secrets and private information out of your files.</p>
        <p>The v1 archive supplies the code, titles, assets, and sharing settings of migrated sketches. Contact the operator if a legacy sketch exposes personal information or is attributed to the wrong person.</p>
        <h2>Who receives data</h2>
        <p>Neon provides authentication, database, and storage services. Cloudflare serves the site, saved snapshots, and media. Hosting providers receive connection information such as IP addresses and requested URLs. The browser may also request package versions or libraries from public services such as jsDelivr and esm.sh. Running a sketch can contact external hosts you allow, which receive the requests directly.</p>
        <p>Playground does not use advertising trackers or third-party analytics. Emailing the operator shares your sender address, message, and any details you include with the operator and the email providers that deliver it. The operator uses that information to handle your request.</p>
        <h2>Retention, deletion, and requests</h2>
        <p>Saved playgrounds stay available until deleted or removed. You can delete your own playground in My playgrounds. Deletion removes the original shared sketch, but existing forks, files still used by forks, and copies others have saved can remain. Cached copies and provider backups may persist after deletion.</p>
        <p>For access, correction, deletion of account data, or help with a migrated sketch, <a href="/contact?topic=privacy">contact the operator</a>. Include your public account or playground link when relevant. The operator may need to verify ownership before changing data. Never send a password or sign-in token.</p>
        <p>Updates to this policy will appear on this page with a revised date.</p>
    </>;
}

function Contact() {
    const params = new URLSearchParams(location.search);
    const slug = params.get('playground');
    const [topic, setTopic] = useState<string>(params.get('topic') === 'report' || slug ? topics[0] : params.get('topic') === 'privacy' ? topics[2] : topics[4]);
    const [reason, setReason] = useState(reasons[0]);
    const [url, setUrl] = useState(slug ? new URL('/p/' + encodeURIComponent(slug), location.origin).href : '');
    const reporting = topic === topics[0];
    const subject = 'Pixi Playground · ' + topic;
    const body = [
        ...(reporting || topic === topics[1] || topic === topics[3] ? ['Playground URL: ' + url.trim()] : []),
        ...(reporting ? ['Reason: ' + reason] : []),
        topic === topics[1] ? 'Original work and my relationship to it: ' : '',
        'Details: ',
    ].filter(Boolean).join('\r\n');
    const compose = 'mailto:' + inbox + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
    return <>
        <p>Contact Chad Engler for support, privacy requests, ownership disputes, or content reports. You can report a playground without opening it or signing in.</p>
        <p class="mail-status"><strong>Email forwarding is pending setup.</strong> You can prepare a message here. Please wait to send it until the address is active.</p>
        <label>What do you need?<select value={topic} onChange={e => setTopic(e.currentTarget.value)}>{topics.map(value => <option key={value}>{value}</option>)}</select></label>
        {(reporting || topic === topics[1] || topic === topics[3]) && <label>Playground URL<input type="url" placeholder="Paste the playground link" value={url} maxLength={1000} onInput={e => setUrl(e.currentTarget.value)}/></label>}
        {reporting && <label>Reason for report<select value={reason} onChange={e => setReason(e.currentTarget.value)}>{reasons.map(value => <option key={value}>{value}</option>)}</select></label>}
        <p>{reporting ? 'In your email, briefly describe where the issue appears. A link and description are enough. Please do not attach harmful material.' :
            topic === topics[1] ? 'Identify the original work, where it appears in the playground, and how you represent the rights holder.' :
            topic === topics[3] ? 'Explain your connection to the original sketch and include any public link that helps establish ownership.' :
            'Describe what you need help with. Keep passwords, sign-in codes, and private account credentials out of your message.'}</p>
        <a class="button primary" href={compose}>Open email draft</a>
        <p>You can also write to <a href={'mailto:' + inbox}>{inbox}</a> from your own email app. Messages are sent when you press Send there.</p>
    </>;
}

export const policyTitles = {terms: 'Terms of Service', privacy: 'Privacy Policy', contact: 'Contact'};
export function PolicyPage({page}: {page: keyof typeof policyTitles}) {
    useEffect(() => { document.title = policyTitles[page] + ' · Pixi Playground'; }, [page]);
    return <><Header/><main class="page policy-page"><h1>{policyTitles[page]}</h1>
        {page !== 'contact' && <p class="policy-date">Launch draft · December 11, 2026</p>}
        {page === 'terms' ? <Terms/> : page === 'privacy' ? <Privacy/> : <Contact/>}
    </main><SiteFooter/></>;
}
