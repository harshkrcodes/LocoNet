-- Run once if you are NOT using spring.jpa.hibernate.ddl-auto=update
ALTER TABLE users ADD COLUMN IF NOT EXISTS bio VARCHAR(300);
