pub mod completion;
pub mod format;
pub mod models;
pub mod pricing;

pub fn sample_invoice() -> models::Invoice {
    let mut invoice = models::Invoice::new("e2e");
    invoice.add_item("apple", 5, 6);
    invoice.add_item("pear", 4, 5);
    invoice
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn subtotal_is_50() {
        assert_eq!(sample_invoice().subtotal(), 50);
    }

    #[test]
    fn total_with_discount_is_42() {
        assert_eq!(sample_invoice().total(16), 42);
    }
}
