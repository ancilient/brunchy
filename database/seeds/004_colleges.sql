-- Demo college details for the college finder (screen 06). Real colleges are set up from the admin panel.
UPDATE colleges SET city = 'Bengaluru', email_domain = 'campus.example.edu', latitude = 12.972000, longitude = 77.595000
 WHERE college_id = (SELECT id FROM (SELECT MIN(college_id) AS id FROM colleges) AS first);
