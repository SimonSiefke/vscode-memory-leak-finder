pub fn apply_discount(amount: u32, percent: u32) -> u32 {
    amount - discount_amount(amount, percent)
}

fn discount_amount(amount: u32, percent: u32) -> u32 {
    amount * percent / 100
}
