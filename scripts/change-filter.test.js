const assert = require('node:assert/strict');
require('../ui/js/v4/agents7.js');
const { filterFiles } = globalThis.NSAgents;

const files = [
  {path: 'src/Foo.js', status: 'modified'},
  {path: 'src/foo.test.js', status: 'added'},
  {path: 'docs/README.md', status: 'unchanged'},
  {path: 'src/функции/Поиск.js', status: 'modified'},
  {path: 'C:\\Users\\Me\\Work\\Report.txt', status: 'added'},
  {path: 'src/a.b[1].js', status: 'modified'},
  {path: 'src/one/index.js', status: 'added'},
  {path: 'src/two/index.js', status: 'deleted'},
  {path: 'lib/index.js', status: 'unchanged'},
  {path: 'docs/Мои\u0306 отчёт.txt', status: 'added'},
];
const originalFiles = files.slice();
const originalValues = files.map(file => ({...file}));
const assertMatches = (query, expected) => {
  const result = filterFiles(files, query);
  assert.deepEqual(result, expected);
  assert.equal(result.length, expected.length);
  result.forEach((file, index) => assert.strictEqual(file, expected[index]));
};

assertMatches('', files);
assertMatches('   \t  ', files);
assertMatches(undefined, files);
assertMatches('  SRC   foo  ', [files[0], files[1]]);
assertMatches('test src foo', [files[1]]);
assertMatches('мой отчёт', [files[9]]);
assertMatches('src\\two', [files[7]]);
assertMatches('C:/Users/Me', [files[4]]);
assertMatches('ФУНКЦИИ поиск', [files[3]]);
assertMatches('c:\\users\\me\\work', [files[4]]);
assertMatches('a.b[1]', [files[5]]);
assertMatches('not-present', []);
assertMatches('index.js', [files[6], files[7], files[8]]);

assert.deepEqual(files, originalValues);
files.forEach((file, index) => assert.strictEqual(file, originalFiles[index]));
console.log('PASS literal change filter, Unicode, path separators, ordering and immutability');
