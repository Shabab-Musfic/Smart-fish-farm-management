function requireAuth(req, res, next) {
    if (!req.session || !req.session.user) {
        return res.status(401).json({ error: 'Unauthorized. Please log in.' });
    }
    next();
}

function requireRole(...allowedRoles) {
    return (req, res, next) => {
        if (!req.session || !req.session.user) {
            return res.status(401).json({ error: 'Unauthorized. Please log in.' });
        }
        if (!allowedRoles.includes(req.session.user.role)) {
            return res.status(403).json({
                error: `Access Denied. Role '${req.session.user.role}' is not permitted to perform this action.`
            });
        }
        next();
    };
}

module.exports = { requireAuth, requireRole };