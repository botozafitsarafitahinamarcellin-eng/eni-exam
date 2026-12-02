CREATE OR REPLACE FUNCTION refuser_suppression_decharge()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  IF current_setting('app.allow_year_data_deletion', true) = 'on' THEN
    RETURN OLD;
  END IF;

  RAISE EXCEPTION 'Les décharges sont conservées et ne peuvent pas être supprimées.'
    USING ERRCODE = '23503', CONSTRAINT = 'decharges_immutables';
END;
$$;
