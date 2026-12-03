CREATE FUNCTION business_search(text) RETURNS tsquery LANGUAGE sql IMMUTABLE PARALLEL SAFE AS $$
 SELECT ts_rewrite(websearch_to_tsquery('english',$1),plainto_tsquery('english','timeout'),
                  plainto_tsquery('english','timeout') || phraseto_tsquery('english','timed out'))
$$;

