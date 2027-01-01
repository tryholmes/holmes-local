// Errors carry a stable `type`, which the Mac app turns into its own message.
export const fail = (res, status, type) => res.status(status).json({ type });

export const bodyOf = (req) => {
  try {
    return typeof req.body === 'object' && req.body !== null ? req.body : {};
  } catch {
    return {};
  }
};
