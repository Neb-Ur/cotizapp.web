BEGIN;
CREATE TABLE findi.customer_reviews (
  id uuid PRIMARY KEY,
  store_id text NOT NULL,
  author_id text NOT NULL,
  stars smallint NOT NULL CHECK (stars BETWEEN 1 AND 5),
  experience text NOT NULL CHECK (experience IN ('Atención','Compra')),
  body text NOT NULL CHECK (length(body) BETWEEN 30 AND 1500),
  photo bytea NOT NULL CHECK (octet_length(photo) BETWEEN 1 AND 350000),
  consent boolean NOT NULL DEFAULT false,
  show_photo boolean NOT NULL DEFAULT false CHECK (NOT show_photo OR consent),
  state text NOT NULL DEFAULT 'pendiente' CHECK (state IN ('pendiente','publicada','rechazada','retirada','oculta')),
  appeal text,
  decision text,
  created_at timestamptz NOT NULL DEFAULT now(),
  resolved_at timestamptz
);
CREATE UNIQUE INDEX customer_reviews_active ON findi.customer_reviews(store_id,author_id,state) WHERE state IN ('pendiente','publicada');
CREATE INDEX customer_reviews_queue ON findi.customer_reviews(state,created_at);
CREATE INDEX customer_reviews_author ON findi.customer_reviews(author_id,created_at);
REVOKE ALL ON findi.customer_reviews FROM PUBLIC;
GRANT SELECT,INSERT,UPDATE ON findi.customer_reviews TO findi_backend;
ALTER TABLE findi.customer_reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY trusted_backend ON findi.customer_reviews TO findi_backend USING(true) WITH CHECK(true);
COMMIT;