## Purpose

Gives a person a simple page to manually exercise the shorten-and-redirect flow end to end without a separate API client.

## Requirements

### Requirement: Demo page for shortening and following a URL
The system SHALL serve a page containing a form to submit a long URL, a display of the resulting short code/URL after submission, and a clickable link that follows the redirect for that short code. The page SHALL also list every shortcode currently in the system as a clickable link to its redirect endpoint, alongside its original long URL.

#### Scenario: Submit and follow a URL from the demo page
- **WHEN** a person enters a long URL into the form and submits it
- **THEN** the page displays the generated short code/URL and a link that, when clicked, navigates to the short code's redirect endpoint

#### Scenario: Re-submitting the same URL shows the existing code
- **WHEN** a person submits a long URL that was already shortened in a previous submission
- **THEN** the page displays the same short code/URL as before

#### Scenario: Home page lists all existing shortcodes
- **WHEN** a person opens the demo page
- **THEN** the page displays a table listing every shortcode in the system as a clickable link, alongside its original long URL
