import Brand from '../components/Brand';
import NavLinks from '../components/NavLinks';
import CopyCommand from '../components/CopyCommand';

export const metadata = { title: 'Update your endpoint | Use My LLM', description: 'Update your Use My LLM endpoint to a published release.' };

export default function UpdateGuide() {
 return <div className="wrap"><nav className="nav"><Brand/><NavLinks/></nav>
  <main className="guide">
   <div className="eyebrow">Keep your endpoint current</div>
   <h1>Update your endpoint.</h1>
   <p className="guide-intro">Update your GitHub fork and, when needed, your database. The update script runs on your computer, then Vercel deploys the new version.</p>

   <section className="guide-step"><div className="eyebrow">01 · Prepare</div><h2>Before you update</h2>
    <ol>
     <li>In your endpoint console, open <strong>Update</strong> and select the release notes. Review any changes to configuration or upgrade steps.</li>
     <li>Use the computer where you cloned your GitHub fork. You need Git, Python 3, Node.js and permission to push to your fork. If you made changes to tracked files, commit or stash them first. The updater installs GitHub CLI if needed and asks you to sign in through your browser.</li>
     <li>If the release requires database migrations, install the <a href="https://www.postgresql.org/download/">PostgreSQL client tools</a> so the <code>pg_dump</code> command is available. Its major version must be at least as new as your database server.</li>
     <li>For an update with migrations, have your database connection string ready. You can find it in Neon under <strong>Connect</strong>. It contains a password, so keep it private. Consider an additional backup or recovery plan, such as a <a href="https://neon.com/docs/introduction/branching">Neon database branch</a>.</li>
    </ol>
   </section>

   <section className="guide-step"><div className="eyebrow">02 · Update</div><h2>Run the update script</h2>
    <p>Open Terminal on macOS or PowerShell on Windows. Go to the <code>use_my_llm</code> folder you cloned when you set up your endpoint. If it is in your home folder, enter:</p>
    <CopyCommand command="cd use_my_llm"/>
    <p>Run the script to install the latest published stable release:</p>
    <CopyCommand command="python3 endpoint/update.py"/>
    <p>On Windows, if <code>python3</code> is not recognized, try:</p>
    <CopyCommand command="py endpoint/update.py"/>
    <p>If prompted, follow the GitHub CLI instructions to sign in to the GitHub account that owns your fork. The script reuses an existing login when available. If your fork uses SSH, your SSH key must also be configured for GitHub.</p>
    <p>The script compares the release with your fork. If it finds migration changes, it asks for your existing database connection string. Paste it and press Enter. Your input is hidden while you type. The script first creates a local backup, then installs the release, applies migrations, and pushes the update to your fork. If no migration changes are detected, it skips the database connection and backup.</p>
    <p>Database backups are saved in <code>use-my-llm-backups</code> inside your home folder. They contain your database records, so keep them private. The script stops if <code>pg_dump</code> cannot create a backup. To use another folder, add <code>--backup-dir</code> followed by its path.</p>
    <p>To choose a specific published release, add <code>--version</code> and its tag. Replace the example below with the version you want:</p>
    <CopyCommand command="python3 endpoint/update.py --version v1.0.1"/>
    <p>On Windows, use <code>py</code> instead of <code>python3</code> if needed. The selected release must be a published GitHub release.</p>
    <p>The script identifies migration changes from the fork’s current branch and assumes its database is already up to date with that branch. If you think a migration was missed, ask it to back up the database and run migrations regardless:</p>
    <CopyCommand command="python3 endpoint/update.py --force-migrations"/>
    <div className="guide-note"><p>The script updates the checked-out <code>main</code> branch only when it can fast-forward to the release. It will stop if tracked changes or divergent commits need attention. It does not force-push or downgrade your fork.</p></div>
   </section>

   <section className="guide-step"><div className="eyebrow">03 · Verify</div><h2>Check your deployment</h2>
    <ol>
     <li>Open your project in Vercel and check <strong>Deployments</strong> for the deployment triggered by the updated fork. Wait for it to complete.</li>
     <li>If the release notes require new environment variables, add them in Vercel and redeploy. Environment variable changes apply to new deployments.</li>
     <li>Open your endpoint console and check the installed version on the <strong>Update</strong> page. Test your endpoint using the <a href="/test">endpoint tester</a> and a dedicated test key.</li>
    </ol>
    <p>If the script stops, read the error, resolve it and run the script again. Migrations run separately, so earlier changes may already have been applied. A failed push or deployment does not undo database changes. See the <a href="https://github.com/Entangld/use_my_llm/blob/main/endpoint/README.md#upgrading-an-existing-installation">endpoint guide</a> for more details.</p>
   </section>
  </main><footer className="foot"><span>© 2026 Entangld Technologies Private Limited</span><span>Choose the model. Keep the control.</span></footer>
 </div>;
}
