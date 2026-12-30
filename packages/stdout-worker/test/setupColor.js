// The tests assert exact ANSI escape codes. chalk picks its color level from the
// terminal, so pin it to basic colors to make the result independent of TTY and env.
process.env.FORCE_COLOR = '1'
