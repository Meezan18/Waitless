const { badRequest } = require('../utils/httpError');

/**
 * Validates req[source] against a zod schema and replaces it with the parsed value.
 * Usage: router.post('/', validate(schema), handler)
 */
const validate = (schema, source = 'body') => (req, _res, next) => {
  const result = schema.safeParse(req[source]);
  if (!result.success) {
    const fields = result.error.issues.map((i) => ({ field: i.path.join('.'), message: i.message }));
    return next(badRequest(fields[0]?.message || 'Invalid input', fields));
  }
  req[source] = result.data;
  next();
};

module.exports = validate;
