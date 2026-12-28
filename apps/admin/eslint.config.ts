import antfu from '@antfu/eslint-config'

export default antfu({
  vue: true,
  markdown: false,
  rules: { 'ts/no-explicit-any': 'error' },
})
