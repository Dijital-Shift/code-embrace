CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
DECLARE
  ref_code text;
BEGIN
  INSERT INTO public.profiles (user_id, email, reminder_utc_hour)
  VALUES (new.id, new.email, 3)
  ON CONFLICT (user_id) DO NOTHING;

  ref_code := lower(coalesce(new.raw_user_meta_data ->> 'ref', ''));
  IF ref_code <> '' THEN
    UPDATE public.referrals
       SET referred_user_id = new.id,
           claimed_at = now()
     WHERE code = ref_code
       AND referred_user_id IS NULL
       AND referrer_id <> new.id;
  END IF;

  -- Paths are voluntary: the member chooses one after profile setup.
  RETURN new;
END;
$function$;