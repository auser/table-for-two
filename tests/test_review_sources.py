import unittest
from unittest.mock import patch
from tools import review_sources as review


class SupplementalSources(unittest.TestCase):
    def setUp(self):
        self.row = dict(id='osmn5', name='Example Sushi', address='10 First St',
                        city='Exampleville', phone='4085550101', url='https://example.org/order',
                        dish='Salmon sashimi', evidence='Salmon sashimi · fresh sliced salmon',
                        checked=str(review.refresh.TODAY))
        self.page = b'<p>Example Sushi 10 First St Exampleville</p><h3>Salmon sashimi</h3><p>fresh sliced salmon</p>'

    def test_branch_and_complete_description(self):
        with patch.object(review.refresh, 'fetch', return_value=(self.row['url'],'text/html',self.page)):
            self.assertTrue(review.recheck(self.row)['fresh'])
        for changed in [self.page.replace(b'10 First', b'18 Fifth'),
                        self.page.replace(b'sliced salmon', b'sliced salmon with sauce'),
                        self.page.replace(b'Salmon sashimi', b'Fish special')]:
            with patch.object(review.refresh, 'fetch', return_value=(self.row['url'],'text/html',changed)):
                self.assertIsNone(review.recheck(self.row))

    def test_unavailable_is_dated_and_expires(self):
        with patch.object(review.refresh, 'fetch', side_effect=TimeoutError()):
            self.assertFalse(review.recheck(self.row)['fresh'])
            self.assertIsNone(review.recheck(dict(self.row,checked='2001-02-03')))
