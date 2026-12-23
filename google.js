import { OAuth2Client } from "google-auth-library";
import { id, ensure, email } from "./core.js";
export const googleReady = Boolean(
  process.env.GOOGLE_CLIENT_ID &&
  process.env.GOOGLE_CLIENT_SECRET &&
  process.env.BASE_URL,
);
export function googleRoutes(app, tx, sid, production) {
  if (!googleReady) return;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const client = new OAuth2Client(
    clientId,
    process.env.GOOGLE_CLIENT_SECRET,
    process.env.BASE_URL + "/auth/google/callback",
  );
  app.get("/auth/google", async (req, res) => {
    const state = id(),
      nonce = id();
    await tx((d) => {
      const s = d.sessions[sid(req)];
      ensure(s && !s.user && s.expires > Date.now());
      s.oauth = { state, nonce, expires: Date.now() + 300000 };
    });
    res.redirect(
      client.generateAuthUrl({
        scope: ["openid", "email", "profile"],
        state,
        nonce,
        prompt: "select_account",
      }),
    );
  });
  app.get("/auth/google/callback", async (req, res) => {
    try {
      const key = sid(req);
      const nonce = await tx((d) => {
        const s = d.sessions[key];
        ensure(
          s?.oauth &&
            s.oauth.state === req.query.state &&
            s.oauth.expires > Date.now() &&
            !s.user,
        );
        const nonce = s.oauth.nonce;
        delete s.oauth;
        return nonce;
      });
      ensure(typeof req.query.code === "string");
      const { tokens } = await client.getToken(req.query.code);
      const ticket = await client.verifyIdToken({
        idToken: tokens.id_token,
        audience: clientId,
      });
      const claims = ticket.getPayload();
      ensure(
        claims?.nonce === nonce && claims.sub && claims.email_verified === true,
      );
      const address = email(claims.email),
        newKey = id();
      const registered = await tx((d) => {
        const prior = d.sessions[key];
        ensure(prior && !prior.user && prior.expires > Date.now());
        let user = d.users.find((v) => v.googleId === claims.sub);
        if (!user) {
          user = d.users.find((v) => v.email === address);
          if (user) {
            ensure(
              !user.googleId &&
                user.role === "driver" &&
                (address.endsWith("@gmail.com") || claims.hd),
            );
            user.googleId = claims.sub;
          }
        }
        ensure(!user || user.role === "driver");
        delete d.sessions[key];
        d.sessions[newKey] = {
          expires: Date.now() + 604800000,
          tickets: [],
          ...(user
            ? { user: user.id }
            : { googleId: claims.sub, email: address }),
        };
        return !!user;
      });
      res.cookie("shaar", newKey, {
        httpOnly: true,
        sameSite: "lax",
        secure: production,
        maxAge: 604800000,
      });
      res.redirect(registered ? "/" : "/?driver=register");
    } catch {
      res.redirect("/?driver=error");
    }
  });
}
