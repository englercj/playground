SET NAMES utf8mb4;
CREATE TABLE playgrounds (
  id INT PRIMARY KEY, slug CHAR(31) NOT NULL UNIQUE, name VARCHAR(127), description VARCHAR(511),
  contents MEDIUMTEXT NOT NULL, pixiVersion VARCHAR(1023) NOT NULL, isPublic TINYINT,
  autoUpdate TINYINT, createdAt DATETIME, updatedAt DATETIME
) ENGINE=InnoDB DEFAULT CHARSET=latin1;
CREATE TABLE external_js (id INT PRIMARY KEY, url VARCHAR(1023), playgroundId INT) ENGINE=InnoDB DEFAULT CHARSET=latin1;
CREATE TABLE tags (id INT PRIMARY KEY, name VARCHAR(255)) ENGINE=InnoDB DEFAULT CHARSET=latin1;
CREATE TABLE playground_tags (playgroundId INT,tagId INT) ENGINE=InnoDB DEFAULT CHARSET=latin1;
CREATE TABLE schema_migrations (migration VARCHAR(255) PRIMARY KEY) ENGINE=InnoDB;
INSERT INTO playgrounds VALUES
  (1,'AaBb','Pinned v4',NULL,'document.body.append("v4 "+PIXI.VERSION);','v4.8.9',1,0,'2018-08-15 09:01:00','2018-08-15 09:01:01'),
  (2,'Abba',NULL,'Unlisted empty v5','','v5.0.4',0,1,'2019-01-02 13:04:05','2019-01-02 13:04:05'),
  (7,'Float','Floating','Windows-1252 source',CONVERT(0x2f2f208020e90d0a USING latin1),'release',1,1,'2020-03-01 12:22:31','2020-03-01 12:22:31'),
  (9,'Custom','Custom runtime','Unknown visibility',REPEAT(' ',524289),'https://example.invalid/pixi.js',NULL,0,'2022-02-01 00:00:00','2023-02-01 00:00:00');
INSERT INTO playgrounds VALUES
  (11,'SkipE',NULL,NULL,'modified','e',1,1,'2026-01-01 00:00:00','2026-01-01 00:00:00');
ALTER TABLE playgrounds ADD author VARCHAR(127), ADD starCount INT, ADD versionsCount INT,
  ADD isFeatured TINYINT, ADD isOfficial TINYINT, ADD lockVersion INT;
INSERT INTO external_js VALUES (100,'https://example.invalid/skipped.js',11), (81,'https://example.invalid/second.js',1),(32,'https://example.invalid/first.js',1),
  (82,'http://example.invalid/past.js',9),(99,'https://example.invalid/orphan.js',NULL);
INSERT INTO tags VALUES (3,'example'),(4,'Two'),(5,'unreferenced');
INSERT INTO playground_tags VALUES (1,3),(1,4),(7,3),(13,3),(9,19),(1,3);
INSERT INTO schema_migrations VALUES ('fixture');
