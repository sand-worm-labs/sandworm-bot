import antfu from '@antfu/eslint-config'

export default antfu({
  // Tests use Node's own runner, so no test framework is installed
  rules: { 'test/no-import-node-test': 'off' },
})
