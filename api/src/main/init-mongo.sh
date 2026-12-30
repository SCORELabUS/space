# Sourced by the official MongoDB entrypoint during first initialization.
# Read values as data, including credentials with quotes or shell characters.
mongosh --quiet --host localhost --eval '
  const admin = db.getSiblingDB("admin");
  const auth = admin.auth(process.env.MONGO_INITDB_ROOT_USERNAME, process.env.MONGO_INITDB_ROOT_PASSWORD);
  if (!auth.ok) quit(1);
  const name = process.env.DATABASE_NAME || "space_db";
  db.getSiblingDB(name).createUser({
    user: process.env.DATABASE_USERNAME || "mongoUser",
    pwd: process.env.DATABASE_PASSWORD || "mongoPassword",
    roles: [{role: "readWrite", db: name}, {role: "dbAdmin", db: name}]
  });
'
