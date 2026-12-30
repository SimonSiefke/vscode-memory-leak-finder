use crate::pricing::apply_discount;

pub trait Priced {
    fn price(&self) -> u32;
}

#[derive(Debug, Clone)]
pub struct LineItem {
    pub name: String,
    pub quantity: u32,
    pub unit_price: u32,
}

impl Priced for LineItem {
    fn price(&self) -> u32 {
        self.quantity * self.unit_price
    }
}

#[derive(Debug, Default)]
pub struct Invoice {
    pub customer: String,
    pub items: Vec<LineItem>,
}

impl Invoice {
    pub fn new(customer: &str) -> Self {
        Self {
            customer: customer.to_string(),
            items: Vec::new(),
        }
    }

    pub fn add_item(&mut self, name: &str, quantity: u32, unit_price: u32) {
        self.items.push(LineItem {
            name: name.to_string(),
            quantity,
            unit_price,
        });
    }

    pub fn subtotal(&self) -> u32 {
        self.items.iter().map(|item| item.price()).sum()
    }

    pub fn total(&self, discount_percent: u32) -> u32 {
        apply_discount(self.subtotal(), discount_percent)
    }
}
