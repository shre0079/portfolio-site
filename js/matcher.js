// Finds the skills a job description names and splits them into "on the résumé" and "not". Pure: no DOM.
// Each entry is [name, aliases as a regex source, flags, notAfter]. Flags default to case-insensitive.
const HAVE = [
  ['Java', 'java'], ['Python', 'python'], ['Bash', 'bash|shell scripting'], ['JavaScript', 'javascript|js|ES6', 'i', '.'],
  ['Spring Boot', 'spring[ -]?boot'], ['FastAPI', 'fast-?api'], ['Git', 'git'], ['GitHub Actions', 'github actions'],
  ['Linux', 'linux|unix'], ['Docker', 'docker|dockerfiles?'], ['AWS', 'aws|amazon web services|ec2|s3'],
  ['Kubernetes', 'kubernetes|k8s'], ['CI/CD', 'ci ?/ ?cd|continuous (?:integration|delivery|deployment)'],
  ['n8n', 'n8n'], ['Kafka', 'kafka'], ['PostgreSQL', 'postgres(?:ql)?'], ['MongoDB', 'mongo(?:db)?'], ['Redis', 'redis'],
  ['React', 'React(?! (?:to|quickly|fast)\\b)(?:\\.js|JS)?|react(?:\\.js|js)', ''], ['WebSocket', 'web ?sockets?'], ['ZeroMQ', 'zero ?mq|zmq'],
  ['Transformers', 'transformers'], ['Quantization', 'quantization|quantisation'], ['Distributed systems', 'distributed systems?'],
  ['OAuth2', 'oauth ?2?(?:\\.0)?'], ['SMTP', 'smtp'],
];
const LACK = [
  ['Go', '[Gg]olang|Go(?!-| (?:to|above|beyond|ahead|live|through)\\b)', ''], ['Rust', 'rust'], ['Terraform', 'terraform'],
  ['Ansible', 'ansible'], ['GCP', 'gcp|google cloud'], ['Azure', 'azure'], ['C#', 'c#'], ['C++', 'c\\+\\+'], ['Ruby', 'ruby'],
  ['Node.js', 'node\\.?js'], ['TypeScript', 'typescript'], ['Angular', 'angular'], ['Vue', 'vue(?:\\.js)?'], ['Django', 'django'],
  ['MySQL', 'mysql'], ['Cassandra', 'cassandra'], ['Elasticsearch', 'elastic ?search'], ['GraphQL', 'graphql'],
  ['Jenkins', 'jenkins'], ['Helm', 'Helm', ''], ['Scala', 'scala'], ['Spark', 'Spark', ''], ['Kotlin', 'kotlin'],
  ['PHP', 'php'], ['RabbitMQ', 'rabbit ?mq'], ['gRPC', 'grpc'], ['Prometheus', 'prometheus'], ['Grafana', 'grafana'],
];
// Custom boundaries so that "Java" is not found in "JavaScript", and "C++" still ends cleanly.
// No lookbehind (older Safari cannot parse it). A version number may follow, as in "Python3".
// `notAfter` adds characters that may not precede a match: "js" must not come from "Vue.js".
const compile = list => list.map(([name, src, flags = 'i', notAfter = '']) =>
  [name, new RegExp(`(?:^|[^A-Za-z0-9+#${notAfter}])(?:${src})(?:\\d+(?:\\.\\d+)*)?(?![A-Za-z0-9+#])`, flags)]);
const have = compile(HAVE), lack = compile(LACK);
const hits = (list, text) => list.filter(([, re]) => re.test(text)).map(([name]) => name);

export function matchJob(text) {
  const s = String(text ?? '');
  const matched = hits(have, s), missing = hits(lack, s);
  const total = matched.length + missing.length;
  return { matched, missing, score: total ? Math.round((100 * matched.length) / total) : null };
}
