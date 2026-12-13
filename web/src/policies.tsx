import {useEffect} from 'preact/hooks';
import {contactEmail} from './routes';
import {Header, SiteFooter} from './ui';

function Terms() {
    return <>
        <h2>What can I share?</h2>
        <p>Share games, art, demos, and experiments you created or have permission to use. Respect copyright and keep required credits and license notices. These rules cover code, uploads, and linked content in public and unlisted playgrounds.</p>
        <p>Keep adult or sexually explicit content, child exploitation, graphic real-life violence or cruelty, and illegal material off Pixi Playground. Threats, harassment, sharing someone’s private information, malware, and phishing are also prohibited.</p>
        <h2 id="forks">Who owns my playground? What does Fork allow?</h2>
        <p>You own your work. When you save it, you allow Pixi Playground to host, run, and display it. Others can fork, edit, and share a copy within Pixi Playground with credit to the source.</p>
        <p>For use elsewhere, follow the creator’s license or ask permission. Third-party assets and migrated playgrounds keep their existing licenses.</p>
        <h2 id="contact">How do I report a playground or get help?</h2>
        <p>Choose <strong>Report playground</strong> in the playground’s actions menu, or email <a href={'mailto:' + contactEmail}>{contactEmail}</a> for reports, copyright claims, privacy requests, or help. Include the playground link when relevant. Pixi Playground may remove content or restrict accounts that violate these terms.</p>
    </>;
}

function Privacy() {
    return <>
        <h2>What stays in my browser?</h2>
        <p>You can edit and run a playground without signing in. Pixi Playground keeps working drafts and editor preferences in your browser. Clearing site data removes those local copies.</p>
        <h2>What happens when I sign in or save?</h2>
        <p>GitHub sign-in shares the profile and email details you authorize with the sign-in provider. Pixi Playground uses an account ID and display name to manage your playgrounds and show your byline.</p>
        <p>Saving publishes your code, settings, description, and preview. Public playgrounds can appear in galleries. Anyone with an unlisted link can open and fork the playground. Uploaded files can also be shared by URL.</p>
        <h2>Who receives data?</h2>
        <p>Hosting providers receive connection details such as your IP address and requested URLs. Opening a playground or hovering over its preview can automatically load third-party scripts and other resources. Those sites receive your browser’s requests and can see your IP address. Pixi Playground uses no advertising trackers or third-party analytics.</p>
        <h2>How do I delete my data?</h2>
        <p>Delete a saved playground from My playgrounds. Existing forks, files they use, and downloaded copies can remain. Caches and backups may retain copies temporarily. For account deletion or other privacy requests, email <a href={'mailto:' + contactEmail}>{contactEmail}</a>.</p>
    </>;
}

export function PolicyPage({page}: {page: 'terms' | 'privacy'}) {
    const title = page === 'terms' ? 'Terms of Service' : 'Privacy Policy';
    useEffect(() => {
        document.title = title + ' · Pixi Playground';
        document.getElementById(location.hash.slice(1))?.scrollIntoView();
    }, [page, title]);
    return <><Header/><main class="page policy-page"><h1>{title}</h1>
        {page === 'terms' ? <Terms/> : <Privacy/>}
    </main><SiteFooter/></>;
}
