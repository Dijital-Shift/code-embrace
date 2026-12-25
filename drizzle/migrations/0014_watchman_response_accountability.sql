ALTER TABLE public.notifications
 ADD COLUMN response_started_at timestamptz,
 ADD COLUMN reached_out_at timestamptz,
 ADD COLUMN reminder_sent_at timestamptz,
 ADD COLUMN source_notification_id uuid REFERENCES public.notifications(notification_id) ON DELETE SET NULL,
 ADD COLUMN subject_watchman_id uuid REFERENCES public.profiles(user_id) ON DELETE SET NULL;
ALTER TABLE public.notifications DROP CONSTRAINT notifications_type_check;
ALTER TABLE public.notifications ADD CONSTRAINT notifications_type_check CHECK (type IN ('missed_checkin','breach_report','watchman_removed','account_deletion','path_status','encouragement','watchman_stepped_down','watchman_unreachable','watchman_unresponsive'));
CREATE UNIQUE INDEX notifications_source_notice_unique ON public.notifications(source_notification_id, type) WHERE source_notification_id IS NOT NULL;
CREATE INDEX notifications_response_due_idx ON public.notifications(response_started_at, notification_id) WHERE response_started_at IS NOT NULL AND reached_out_at IS NULL;
CREATE INDEX notifications_subject_watchman_idx ON public.notifications(subject_watchman_id);
CREATE INDEX notifications_recipient_notice_idx ON public.notifications(partner_id, created_at DESC) WHERE acknowledged_at IS NULL;
COMMENT ON COLUMN public.notifications.reached_out_at IS 'Explicit contact attempted by this recipient. Not proof of delivery, a reply, or resolution.';
COMMENT ON COLUMN public.notifications.response_started_at IS 'Initial alert response clock. NULL on legacy alerts; no retrospective escalation.';
CREATE FUNCTION public.step_down_watchman(_watchman_id uuid, _path_id uuid, _reason text) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE seat_id uuid; owner_id uuid; path_title text; who text; notice_id uuid;
BEGIN
 IF length(btrim(_reason)) < 15 OR length(btrim(_reason)) > 500 THEN RAISE EXCEPTION 'A reason of 15–500 characters is required.'; END IF;
 SELECT l.user_id, l.title INTO owner_id, path_title FROM public.lanes l WHERE l.lane_id = _path_id FOR UPDATE;
 IF owner_id IS NULL THEN RAISE EXCEPTION 'Path not found.'; END IF;
 SELECT pw.id INTO seat_id FROM public.path_watchmen pw WHERE pw.path_id = _path_id AND pw.watchman_id = _watchman_id AND pw.status = 'active' FOR UPDATE;
 IF seat_id IS NULL THEN RAISE EXCEPTION 'You are no longer watching this Path.'; END IF;
 SELECT coalesce(nullif(btrim(first_name), ''), 'Your Watchman') INTO who FROM public.profiles WHERE user_id = _watchman_id;
 UPDATE public.path_watchmen SET status = 'removed' WHERE id = seat_id;
 INSERT INTO public.notifications(lane_id,partner_id,type,status,channel,message_content,sent_at,subject_watchman_id)
 VALUES (_path_id,owner_id,'watchman_stepped_down','sent','in_app',who || ' stepped down from ' || path_title || '. Reason: ' || btrim(_reason),now(),_watchman_id)
 RETURNING notification_id INTO notice_id;
 RETURN notice_id;
END; $$;
REVOKE EXECUTE ON FUNCTION public.step_down_watchman(uuid,uuid,text) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.step_down_watchman(uuid,uuid,text) TO service_role;