import Ajv from 'ajv'

const ajv = new Ajv({ allErrors: true })

const onboardInfoSchema = {
  type: 'object',
  properties: {
    age: { type: 'string' },
    purpose: { type: 'string' },
    goalTime: { type: 'number', minimum: 0 },
    country: { type: 'string' },
    userSource: { type: 'string' },
    languageStrength: { type: 'string' },
  },
  required: ['age', 'purpose', 'goalTime', 'country', 'userSource', 'languageStrength'],
  additionalProperties: false,
}

export const validateOnboardInfo = ajv.compile(onboardInfoSchema)
