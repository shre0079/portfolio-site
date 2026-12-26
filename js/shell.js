// The little terminal in the contact section. Pure: returns what to print, the app prints it.
const LINKS = {
  llm: 'https://llm.shreyash.engineer/',
  market: 'https://dcm.shreyash.engineer/',
  github: 'https://github.com/shre0079/',
  linkedin: 'https://www.linkedin.com/in/smish9/',
  resume: 'assets/Shreyash_Mishra_Resume.pdf',
};
export const COMMANDS = [
  { name: 'help', help: 'list commands' },
  { name: 'whoami', help: 'one-line introduction' },
  { name: 'ls', help: 'list files' },
  { name: 'cat about.txt', help: 'who I am' },
  { name: 'cat skills.txt', help: 'what I use' },
  { name: 'kubectl get pods', help: 'what is running' },
  { name: 'kubectl get nodes', help: 'where it runs' },
  ...Object.keys(LINKS).map(k => ({ name: `open ${k}`, help: `open ${k === 'llm' ? 'the LLM network' : k === 'market' ? 'the marketplace' : k}` })),
  { name: 'sudo hire shreyash', help: 'the important one' },
  { name: 'uptime', help: 'how long I have been at this' },
  { name: 'clear', help: 'clear the screen' },
  { name: 'exit', help: 'try to leave' },
];
const OUTPUT = new Map(Object.entries({
  help: () => ({ lines: COMMANDS.map(c => `${c.name.padEnd(20)}${c.help}`) }),
  whoami: () => ({ lines: ['Shreyash Mishra, backend engineer'] }),
  ls: () => ({ lines: ['about.txt  skills.txt  resume.pdf'] }),
  'cat about.txt': () => ({ lines: [
    'Backend engineer working on distributed systems and cloud infrastructure.',
    'AWS Certified Solutions Architect.',
    'Completed CKA (Kubernetes administrator) coursework on Coursera.',
    'B.Tech Computer Science, Bennett University, class of 2028.'] }),
  'cat skills.txt': () => ({ lines: [
    'Java, Python, Bash, JavaScript', 'Spring Boot, FastAPI',
    'Git, GitHub Actions, Linux, Docker, AWS, Kubernetes, n8n, Kafka', 'PostgreSQL, MongoDB, Redis'] }),
  // Kept to 32 columns so the table holds its shape on a phone.
  'kubectl get pods': () => ({ lines: [
    'NAME                READY STATUS',
    'llm-coordinator     1/1   Running',
    'compute-marketplace 1/1   Running',
    'internship-pipeline 1/1   Running',
    'shreyash-coffee     0/1   Pending',
    '(a joke cluster, not a live one)'] }),
  'kubectl get nodes': () => ({ lines: [
    'NAME        STATUS   ROLES',
    'brain       Ready    control-plane',
    'keyboard    Ready    worker',
    'sleep       NotReady <none>'] }),
  'sudo hire shreyash': () => ({ lines: [
    '[sudo] password for recruiter: ********', 'Permission granted. One step left, it needs a human:',
    'write to shreyashshree0079@gmail.com'], action: 'hire' }),
  uptime: () => ({ lines: ['up since August 2024, when the degree started. Load average: high, still shipping.'] }),
  clear: () => ({ lines: [''], action: 'clear' }),
  exit: () => ({ lines: ['This is a web page. You can check out any time you like, but the tab stays open.'] }),
  ...Object.fromEntries(Object.entries(LINKS).map(([k, href]) => [`open ${k}`, () => ({ lines: [`Opening ${href}`], href })])),
}));

export function runCommand(str) {
  const cmd = String(str).trim().replace(/\s+/g, ' ');
  if (!cmd) return { lines: [] };
  const fn = OUTPUT.get(cmd.toLowerCase());
  return fn ? fn() : { lines: [`${cmd.slice(0, 60)}: command not found. Try help.`] };
}
